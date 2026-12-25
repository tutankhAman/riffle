import { and, eq, inArray, sql } from "drizzle-orm";
import { tables, type Database } from "@riffle/db";
import { empty, clearHistory } from "@riffle/core/library";
import { allStories } from "@riffle/core/catalog";
import {
	eventSchema,
	applyEvent,
	guestSchema,
	mergeGuest,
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
export async function loadReader(db: Database | Tx, userId: string) {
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
const stories = new Map<string, (typeof allStories)[number]>(
	allStories.map((s) => [s.id, s]),
);
async function validate(tx: Tx, batch: unknown[]) {
	const rows = await tx
		.select({ id: ideas.id })
		.from(ideas)
		.innerJoin(editions, eq(ideas.editionId, editions.id))
		.where(
			and(
				eq(ideas.published, true),
				eq(editions.published, true),
				inArray(ideas.id, [...stories.keys()]),
			),
		);
	const active = new Set(rows.map((r) => r.id));
	const invalid: number[] = [];
	const valid: ReaderEvent[] = [];
	batch.forEach((raw, index) => {
		const parsed = eventSchema.safeParse(raw);
		if (!parsed.success) {
			invalid.push(index);
			return;
		}
		const event = parsed.data;
		if (
			event.at > Date.now() + 60000 ||
			("idea" in event && !active.has(event.idea)) ||
			("key" in event &&
				event.enabled &&
				!rows.some((row) =>
					event.kind === "saved"
						? row.id === event.key
						: stories.get(row.id)?.bookId === event.key,
				))
		) {
			invalid.push(index);
			return;
		}
		valid.push(event);
	});
	return { invalid, valid };
}
// The owner row is locked for this transaction. Credit just the part of
// this interval outside the existing multirange, including offline replays.
async function credit(
	tx: Tx,
	userId: string,
	bookId: string,
	event: Extract<ReaderEvent, { kind: "exposure" }>,
) {
	const end = event.at * 1000;
	const start = end - Math.round(event.ms * 1000);
	const span = sql`int8multirange(int8range(${start}::bigint,${end}::bigint,'[)'))`;
	const [previous] = await tx
		.select({
			overlap: sql<number>`(select coalesce(sum(upper(r)-lower(r)),0)::float8 from unnest(${activityWindows.spans} * ${span}) r)`,
		})
		.from(activityWindows)
		.where(
			and(
				eq(activityWindows.userId, userId),
				eq(activityWindows.bookId, bookId),
				eq(activityWindows.day, event.day),
			),
		);
	await tx
		.insert(activityWindows)
		.values({ userId, bookId, day: event.day, spans: span })
		.onConflictDoUpdate({
			target: [
				activityWindows.userId,
				activityWindows.bookId,
				activityWindows.day,
			],
			set: { spans: sql`${activityWindows.spans} + excluded.spans` },
		});
	return Math.max(0, event.ms - (previous?.overlap ?? 0) / 1000);
}
async function applyBatch(
	tx: Tx,
	userId: string,
	state: Snapshot,
	events: ReaderEvent[],
) {
	const accepted: string[] = [],
		duplicates: string[] = [];
	let next = state;
	for (const event of events) {
		const bookId = "idea" in event ? stories.get(event.idea)?.bookId : null;
		const inserted = await tx
			.insert(receipts)
			.values({
				id: event.id,
				userId,
				kind: event.kind,
				bookId: bookId ?? null,
			})
			.onConflictDoNothing()
			.returning({ id: receipts.id });
		if (!inserted.length) {
			duplicates.push(event.id);
			continue;
		}
		accepted.push(event.id);
		if (
			event.kind === "exposure" &&
			bookId &&
			stories.get(event.idea)?.credit === "Original"
		) {
			next = applyEvent(next, {
				...event,
				ms: await credit(tx, userId, bookId, event),
			});
		} else next = applyEvent(next, event);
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
		const current = await loadReader(tx, userId);
		if (command.epoch !== current.epoch) return { error: "epoch" } as const;
		let next: Snapshot;
		let accepted: string[] = [],
			duplicates: string[] = [],
			invalid: number[] = [];
		if (command.kind === "events") {
			const batch = await validate(tx, command.events);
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
			));
			if (!accepted.length)
				return { ...current, accepted, duplicates, invalid };
		} else if (command.kind === "merge") {
			const guest = guestSchema.safeParse(command.guest);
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
			await tx
				.insert(receipts)
				.values({ userId, id: command.id, kind: "merge" });
			next = mergeGuest(current, guest.data, command.choice);
			accepted.push(command.id);
		} else {
			if (command.revision !== current.revision)
				return { error: "revision" } as const;
			const book = command.book;
			if (book && !allStories.some((item) => item.bookId === book))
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
