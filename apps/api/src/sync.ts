import retired from "../../../.catalog-cache/retired.json" with {
	type: "json",
};
import { and, eq, inArray, sql } from "drizzle-orm";
import { tables, type Database } from "@riffle/db";
import { empty, clearHistory } from "@riffle/core/library";
import {
	allStories,
	isPrepared,
	makePrepared,
	storyEdition,
} from "@riffle/core/catalog";
import { directory } from "./directory";
import {
	eventInput,
	catalogId,
	allowsEvent,
	allowsGuest,
	syncCatalog,
	applyEvent,
	snapshotSchema,
	mergeGuest,
	type GuestIdea,
	type ReaderEvent,
	type Snapshot,
} from "@riffle/core/sync";

const { readers, receipts, editions, ideas, activityWindows } = tables;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Envelope = { owner: string; revision: number; epoch: number };
type Command = Envelope &
	(
		| { kind: "events"; events: unknown[] }
		| { kind: "merge"; id: string; guest: unknown; choice: "guest" | "account" }
		| { kind: "erase"; book?: string | undefined }
	);
export async function loadReader(
	db: Database,
	userId: string,
): Promise<typeof readers.$inferSelect> {
	const [row] = await db
		.select()
		.from(readers)
		.where(eq(readers.userId, userId));
	return (
		row ?? {
			userId,
			data: empty(),
			revision: 0,
			epoch: 0,
			positions: {},
			modes: {},
		}
	);
}
export async function lockReader(db: Tx, userId: string) {
	// Account deletion locks the user before cascading to readers. Keep that
	// order when inserting receipts and reports, which reference the same user.
	const [owner] = await db
		.select({ id: tables.user.id })
		.from(tables.user)
		.where(eq(tables.user.id, userId))
		.for("key share");
	if (!owner) return;
	await db
		.insert(readers)
		.values({ userId, data: empty() })
		.onConflictDoNothing();
	const [row] = await db
		.select()
		.from(readers)
		.where(eq(readers.userId, userId))
		.for("update");
	if (!row) throw new Error("Reader unavailable");
	return row;
}
// Never install server-side selections in the browser's shared catalog.
// A transaction resolves only the editions referenced by this reader.
export async function readerCatalog(
	db: Database | Tx,
	requested: { ideas?: string[]; books?: string[] },
) {
	// Guest interests and saved lists arrive as arbitrary strings. Invalid
	// references must fail validation without reaching PostgreSQL.
	const valid = (id: string) => catalogId.safeParse(id).success;
	const ideaIds = new Set(requested.ideas?.filter(valid));
	const bookIds = new Set(requested.books?.filter(valid));
	const fixtures = allStories.filter(
		(s) => !isPrepared(s) && (ideaIds.has(s.id) || bookIds.has(s.bookId)),
	);
	const visible = fixtures.length
		? await db
				.select({ id: ideas.id, edition: editions.id })
				.from(ideas)
				.innerJoin(editions, eq(ideas.editionId, editions.id))
				.where(
					and(
						eq(ideas.published, true),
						eq(editions.published, true),
						inArray(
							ideas.id,
							fixtures.map((s) => s.id),
						),
					),
				)
		: [];
	const active = new Map(visible.map((row) => [row.id, row.edition]));
	const entries = await directory(db, {
		ideas: [...ideaIds],
		books: [...bookIds],
	});
	return syncCatalog([
		...fixtures.filter((story) => active.get(story.id) === storyEdition(story)),
		...entries.map((entry) => makePrepared(entry)),
	]);
}

// The retired launch editions each had 30 single-paragraph ideas. Only the
// guest importer can use these anchors, never the reader or new activity.
const archivedIdeas = new Map(
	retired.flatMap((edition) => {
		const bookId = edition.replace(/-v\d+$/, "");
		const anchor = { bookId, credit: "Original", blockCount: 1 } as const;
		return Array.from(
			{ length: 30 },
			(_, i) => [edition + "-" + (i + 1), anchor] as const,
		);
	}),
);
const archivedBooks = new Set(
	Array.from(archivedIdeas.values(), (idea) => idea.bookId),
);

// Use UTC for calendar validation only. The supplied day is local to the reader.
function normalizeDay(day: string) {
	const [year = 0, month = 0, date = 0] = day.split("-").map(Number);
	const value = new Date(Date.UTC(year, month - 1, date));
	if (
		value.getUTCFullYear() !== year ||
		value.getUTCMonth() !== month - 1 ||
		value.getUTCDate() !== date
	)
		return;
	return [year, month, date].join("-");
}
async function validCoverage(
	tx: Tx,
	edition: string,
	volume: { position: number; read: [number, number][] },
) {
	const { segments } = tables;
	const keys = [...new Set([volume.position, ...volume.read.map(([i]) => i)])];
	const rows = await tx
		.select({
			key: segments.ordinal,
			weight: sql<number>`char_length(${segments.content})`,
		})
		.from(segments)
		.where(
			and(eq(segments.editionId, edition), inArray(segments.ordinal, keys)),
		);
	const source = new Map(rows.map((r) => [r.key, r.weight]));
	return (
		source.has(volume.position) &&
		volume.read.every(([key, value]) => source.get(key) === value)
	);
}
async function validate(
	tx: Tx,
	batch: unknown[],
	current: Snapshot,
	userId: string,
) {
	const parsed = batch.map((raw) => eventInput.safeParse(raw));
	const requested = { ideas: [] as string[], books: [] as string[] };
	for (const result of parsed) {
		if (!result.success) continue;
		const e = result.data;
		if ("idea" in e) requested.ideas.push(e.idea);
		else if (e.kind === "taste")
			for (const id of e.taste.samples) requested.ideas.push(id);
		else if (e.kind === "likes") requested.books.push(e.key);
		else requested.ideas.push(e.key);
	}
	const catalog = await readerCatalog(tx, requested);
	// Imported cards use owner-scoped IDs. Only read counts, never private text.
	const privateIds = requested.ideas.flatMap((key) => {
		const match = /^private-([a-f0-9-]{36})-\d+$/.exec(key);
		return match ? [match[1]!] : [];
	});
	const owned = new Set<string>();
	if (privateIds.length) {
		const books = tables.imports;
		const rows = await tx
			.select({
				id: books.id,
				count: sql<number>`jsonb_array_length(${books.cards}->'ideas')`,
			})
			.from(books)
			.where(and(eq(books.userId, userId), inArray(books.id, privateIds)));
		for (const row of rows)
			for (let i = 0; i < row.count; i++) owned.add(`private-${row.id}-${i}`);
	}
	// Preference edits send the full sample list, including previously retired ideas.
	const retainedSamples = new Set(
		current.data.taste.samples.filter((id) => archivedIdeas.has(id)),
	);
	const invalid: number[] = [];
	const valid: ReaderEvent[] = [];
	for (const [index, result] of parsed.entries()) {
		if (!result.success) {
			invalid.push(index);
			continue;
		}
		const event = result.data;
		// A takedown cannot prevent a reader from removing an existing preference.
		const removing =
			"key" in event &&
			!event.enabled &&
			current.data[event.kind]?.includes(event.key);
		if (
			event.at > Date.now() + 60000 ||
			(!removing &&
				!("key" in event && event.kind !== "likes" && owned.has(event.key)) &&
				!allowsEvent(event, catalog, retainedSamples))
		) {
			invalid.push(index);
			continue;
		}
		if (event.kind === "exposure") {
			const day = normalizeDay(event.day);
			if (
				!day ||
				(event.volume &&
					!(await validCoverage(tx, event.edition, event.volume)))
			) {
				invalid.push(index);
				continue;
			}
			event.day = day;
		}
		valid.push(event);
	}
	return { invalid, valid, catalog };
}
type Exposure = Extract<ReaderEvent, { kind: "exposure" }>;
type Interval = { bookId: string; event: Exposure };

// The reader lock serializes batches for this owner. PostgreSQL evaluates
// both CTEs against one snapshot, so prior spans exclude the current write.
// Unioning before subtraction handles overlaps inside the batch too.
async function credit(tx: Tx, userId: string, intervals: Interval[]) {
	if (!intervals.length) return [];
	const spans = intervals.map(({ bookId, event }) => {
		const end = event.at * 1000;
		const start = end - Math.round(event.ms * 1000);
		return sql`(${bookId}::text,${event.day}::text,int8range(${start}::bigint,${end}::bigint,'[)'))`;
	});
	return tx.execute<{ book: string; day: string; ms: number }>(sql`
 with incoming as (
   select book, day, range_agg(span) as spans
   from (values ${sql.join(spans, sql`,`)}) as batch(book,day,span)
   group by book, day
 ), persisted as (
   insert into activity_windows (user_id, book_id, day, spans)
   select ${userId}, book, day, spans from incoming
   on conflict (user_id,book_id,day)
   do update set spans=activity_windows.spans + excluded.spans
 )
 select i.book,i.day,
   (select coalesce(sum(upper(r)-lower(r)),0)::float8/1000
    from unnest(i.spans - coalesce(w.spans,'{}'::int8multirange)) r) as ms
 from incoming i
 left join activity_windows w
 on w.user_id=${userId} and w.book_id=i.book and w.day=i.day
 `);
}
async function applyBatch(
	tx: Tx,
	userId: string,
	state: Snapshot,
	events: ReaderEvent[],
	catalog: ReturnType<typeof syncCatalog>,
) {
	const stories = catalog.byIdea;
	const accepted: string[] = [],
		duplicates: string[] = [];
	let next = state;
	if (!events.length) return { next, accepted, duplicates };
	const inserted = await tx
		.insert(receipts)
		.values(
			events.map((event) => ({
				id: event.id,
				userId,
				kind: event.kind,
				bookId:
					"idea" in event ? (stories.get(event.idea)?.bookId ?? null) : null,
			})),
		)
		.onConflictDoNothing()
		.returning({ id: receipts.id });
	const intervals: Interval[] = [];
	const fresh = new Set(inserted.map((row) => row.id));
	for (const event of events) {
		const bookId = "idea" in event ? stories.get(event.idea)?.bookId : null;
		if (!fresh.delete(event.id)) {
			duplicates.push(event.id);
			continue;
		}
		accepted.push(event.id);
		if (
			event.kind === "exposure" &&
			bookId &&
			stories.get(event.idea)?.credit === "Original"
		) {
			intervals.push({ bookId, event });
			next = applyEvent(next, { ...event, ms: 0 }, catalog);
		} else next = applyEvent(next, event, catalog);
	}
	for (const { book, day, ms } of await credit(tx, userId, intervals)) {
		// applyEvent clones each touched entry and its day counters.
		const entry = next.data.history[book];
		if (!entry) throw new Error("Missing exposure entry");
		entry.days[day] = (entry.days[day] ?? 0) + ms;
	}
	return { next, accepted, duplicates };
}
export async function synchronize(
	db: Database,
	userId: string,
	command: Command,
) {
	if (command.owner !== userId) return { error: "owner" } as const;
	return db.transaction(async (tx) => {
		const current = await lockReader(tx, userId);
		if (!current) return { error: "owner" } as const;
		if (command.epoch !== current.epoch) return { error: "epoch" } as const;
		let next: Snapshot;
		let accepted: string[] = [],
			duplicates: string[] = [],
			invalid: number[] = [];
		if (command.kind === "events") {
			const batch = await validate(tx, command.events, current, userId);
			invalid = batch.invalid;
			if (command.revision !== current.revision) {
				const ids = batch.valid.map((e) => e.id);
				const known = await tx
					.select({ id: receipts.id })
					.from(receipts)
					.where(and(eq(receipts.userId, userId), inArray(receipts.id, ids)));
				const seen = new Set(known.map((r) => r.id));
				if (ids.some((id) => !seen.has(id)))
					return { error: "revision" } as const;
				return { ...current, accepted, duplicates: ids, invalid };
			}
			({ next, accepted, duplicates } = await applyBatch(
				tx,
				userId,
				current,
				batch.valid,
				batch.catalog,
			));
			if (!accepted.length)
				return { ...current, accepted, duplicates, invalid };
		} else if (command.kind === "merge") {
			const guest = snapshotSchema.safeParse(command.guest);
			if (!guest.success) return { error: "invalid" } as const;
			const [known] = await tx
				.select()
				.from(receipts)
				.where(and(eq(receipts.userId, userId), eq(receipts.id, command.id)));
			if (known)
				return known.kind === "merge"
					? { ...current, accepted, duplicates: [command.id], invalid }
					: ({ error: "invalid" } as const);
			if (command.revision !== current.revision)
				return { error: "revision" } as const;
			const { data, positions, modes } = guest.data;
			const catalog = await readerCatalog(tx, {
				ideas: [
					...data.saved,
					...(data.ideaLikes ?? []),
					...data.taste.samples,
				],
				books: [
					...data.likes,
					...Object.keys(data.history),
					...Object.keys(positions),
					...Object.keys(modes),
				],
			});
			if (
				!allowsGuest(guest.data, {
					byIdea: new Map<string, GuestIdea>([
						...archivedIdeas,
						...catalog.byIdea,
					]),
					books: new Set([...archivedBooks, ...catalog.books.keys()]),
				})
			)
				return { error: "invalid" } as const;
			for (const [book, entry] of Object.entries(data.history)) {
				const v = entry.volume;
				if (!v) continue;
				const anchor = catalog.books.get(book);
				if (
					!anchor ||
					!isPrepared(anchor) ||
					anchor.access !== "complete" ||
					anchor.editionId !== v.edition ||
					!(await validCoverage(tx, v.edition, {
						position: v.position,
						read: Object.entries(v.weights).map(([k, w]) => [Number(k), w]),
					}))
				)
					return { error: "invalid" } as const;
			}
			await tx
				.insert(receipts)
				.values({ userId, id: command.id, kind: "merge" });
			next = mergeGuest(current, guest.data, command.choice);
			accepted.push(command.id);
		} else {
			if (command.revision !== current.revision)
				return { error: "revision" } as const;
			const book = command.book;
			if (
				book &&
				!Object.hasOwn(current.data.history, book) &&
				!Object.hasOwn(current.positions, book) &&
				!Object.hasOwn(current.modes, book) &&
				!(await readerCatalog(tx, { books: [book] })).books.has(book)
			)
				return { error: "invalid" } as const;
			const positions = book ? { ...current.positions } : {};
			const modes = book ? { ...current.modes } : {};
			if (book) {
				delete positions[book];
				delete modes[book];
			}
			next = {
				...current,
				data: clearHistory(current.data, book),
				positions,
				modes,
				epoch: current.epoch + 1,
			};
			// A pending or completed recommendation cannot outlive its reading history.
			await tx
				.update(tables.weeklyChoices)
				.set({ job: null, expires: null, candidates: null, choice: null })
				.where(eq(tables.weeklyChoices.userId, userId));
			await tx
				.delete(activityWindows)
				.where(
					and(
						eq(activityWindows.userId, userId),
						book ? eq(activityWindows.bookId, book) : undefined,
					),
				);
			await tx
				.delete(receipts)
				.where(
					and(
						eq(receipts.userId, userId),
						book ? eq(receipts.bookId, book) : sql`true`,
					),
				);
		}
		const [row] = await tx
			.update(readers)
			.set({
				revision: current.revision + 1,
				epoch: next.epoch,
				positions: next.positions,
				modes: next.modes,
				data: next.data,
			})
			.where(eq(readers.userId, userId))
			.returning();
		if (!row) throw new Error("Sync failed");
		return { ...row, accepted, duplicates, invalid };
	});
}
