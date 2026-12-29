import { type Clip, speechKey } from "@riffle/ai/speech";
import { type Database, tables } from "@riffle/db";
import { editorialCopy, opening } from "@riffle/db/editorial";
import { enqueue } from "@riffle/db/jobs";
import type { Store } from "@riffle/infrastructure";
import { and, eq, inArray, sql } from "drizzle-orm";

const { books, ideas, editions, manifests, jobs, outbox, synthesis } = tables;
type Claimed = typeof jobs.$inferSelect & { lease: string };
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Input = { ideaId: string; locale: Clip["locale"] };

export class Unavailable extends Error {
	constructor() {
		super("Clip unavailable");
	}
}

function decode(job: Claimed): Input {
	let input: unknown;
	try {
		input = JSON.parse(job.input);
	} catch {
		throw new Unavailable();
	}
	if (
		job.kind !== "flux" ||
		!input ||
		typeof input !== "object" ||
		!("ideaId" in input) ||
		typeof input.ideaId !== "string" ||
		!("locale" in input) ||
		(input.locale !== "en" && input.locale !== "hi") ||
		Object.keys(input).length !== 2
	)
		throw new Unavailable();
	return { ideaId: input.ideaId, locale: input.locale };
}

// Hindi has a single localized passage. English displays an opening above the hook.
function cardText(id: string, locale: Clip["locale"], hook: string) {
	const setup = locale === "en" && opening(id);
	return setup ? setup + " " + hook : hook;
}

async function approved(
	tx: Tx,
	{ ideaId, locale }: Input,
	translating = false,
) {
	if (locale !== "en" && locale !== "hi") throw new Unavailable();
	// Keep the edition locked through enqueue or accounting. Withdrawal obtains
	// an exclusive lock on this same row before canceling pending work.
	const [row] = await tx
		.select({
			editionId: editions.id,
			genre: books.genre,
			text: locale === "en" ? ideas.hook : ideas.hookHi,
			metadata: manifests.metadata,
			depth: editions.depth,
			original: editions.original,
		})
		.from(editions)
		.innerJoin(ideas, eq(ideas.editionId, editions.id))
		.innerJoin(books, eq(books.id, editions.bookId))
		.innerJoin(manifests, eq(manifests.editionId, editions.id))
		.where(
			and(
				eq(ideas.id, ideaId),
				eq(ideas.published, true),
				eq(editions.published, true),
			),
		)
		.for("share");
	const rights = row?.metadata?.rights;
	const field = locale === "en" ? "hook" : "hookHi";
	const hook = editorialCopy(ideaId)?.[field] ?? row?.text;
	const text = hook?.trim() && cardText(ideaId, locale, hook);
	if (
		!row ||
		row.metadata?.id !== row.editionId ||
		!row.original ||
		row.depth !== row.metadata.depth ||
		(row.depth === "complete" && rights?.full !== true) ||
		!row.metadata.review?.by?.trim() ||
		rights?.narrate !== true ||
		rights.distribute !== true ||
		rights.excerpt !== true ||
		((locale === "hi" || translating) && rights.translate !== true) ||
		!text?.trim() ||
		text.length > 2000
	)
		throw new Unavailable();
	const clip: Clip = {
		idea: ideaId,
		reelGenre: row.genre,
		locale,
		text,
		scope: "public/" + row.editionId,
	};
	const key = speechKey("flux", clip);
	const id = key.slice("flux/".length, -".mp3".length);
	return { clip, key, id, editionId: row.editionId };
}

export async function requestClip(
	db: Database,
	ideaId: string,
	locale: Clip["locale"],
) {
	return db.transaction(async (tx) => {
		const { id, key, editionId } = await approved(tx, { ideaId, locale });
		const created = await enqueue(tx, {
			id,
			kind: "flux",
			editionId,
			input: JSON.stringify({ ideaId, locale }),
		});
		return { id, key, created };
	});
}

export async function runClip(
	db: Database,
	job: Claimed,
	store: Store,
	synthesize: (clip: Clip) => Promise<Uint8Array>,
): Promise<string> {
	const input = decode(job);
	async function check(recordCall = false) {
		return db.transaction(async (tx) => {
			const { clip, key, id, editionId } = await approved(tx, input);
			if (job.editionId !== editionId || job.id !== id) throw new Unavailable();
			const [active] = await tx
				.select({ id: jobs.id })
				.from(jobs)
				.where(
					and(
						eq(jobs.id, id),
						eq(jobs.kind, "flux"),
						eq(jobs.input, job.input),
						eq(jobs.editionId, editionId),
						eq(jobs.status, "running"),
						eq(jobs.lease, job.lease),
						sql`${jobs.available}>clock_timestamp()`,
					),
				)
				.for("share");
			if (!active) throw new Error("Clip lease lost");
			if (recordCall)
				await tx.insert(synthesis).values({
					id: crypto.randomUUID(),
					jobId: id,
					ideaId: clip.idea,
					locale: clip.locale,
					provider: "flux",
					characters: [...clip.text].length,
				});
			return { clip, key };
		});
	}
	const { key } = await check();
	if (await store.get(key)) {
		await check();
		return key;
	}
	// Record attempts before dispatch, including provider timeouts. No transaction
	// spans provider or storage I/O.
	const { clip } = await check(true);
	const bytes = await synthesize(clip);
	if (!bytes.byteLength) throw new Error("Empty clip");
	await check();
	try {
		await store.put(key, bytes, "audio/mpeg");
	} finally {
		// An upload may land after withdrawal's delete, even when the upload times
		// out locally. A successor lease can safely reuse the same approved object.
		await check().catch(async (error: unknown) => {
			if (error instanceof Unavailable) await store.remove(key);
			throw error;
		});
	}
	return key;
}

export async function withdraw(
	db: Database,
	editionId: string,
	store: Store,
	liveStore: Store = store,
): Promise<void> {
	const clips = await db.transaction(async (tx) => {
		await tx
			.update(editions)
			.set({ published: false })
			.where(eq(editions.id, editionId));
		const matching = eq(jobs.editionId, editionId);
		const changed = await tx
			.update(jobs)
			.set({ status: "withdrawn", lease: null, output: null })
			.where(matching)
			.returning({ kind: jobs.kind, id: jobs.id });
		await tx
			.delete(outbox)
			.where(
				inArray(
					outbox.id,
					tx.select({ id: jobs.id }).from(jobs).where(matching),
				),
			);
		const content = await tx
			.select({
				id: ideas.id,
				genre: books.genre,
				hook: ideas.hook,
				hookHi: ideas.hookHi,
				editionId: ideas.editionId,
			})
			.from(ideas)
			.innerJoin(editions, eq(editions.id, ideas.editionId))
			.innerJoin(books, eq(books.id, editions.bookId))
			.where(eq(ideas.editionId, editionId));
		const live = await tx
			.select({ key: tables.narrationAssets.key })
			.from(tables.narrationAssets)
			.where(eq(tables.narrationAssets.editionId, editionId));
		return [
			...live.map((row) => row.key),
			...changed
				.filter((row) => row.kind === "flux" && /^[0-9a-f]{64}$/.test(row.id))
				.map((row) => "flux/" + row.id + ".mp3"),
			...new Set(
				content.flatMap((row) => {
					const clips = variants(row);
					const legacy = { ...row, genre: undefined };
					// Releases before genre selection used the default speaker.
					clips.push(...variants(legacy));
					// Include pre-opening keys when withdrawing older releases.
					clips.push(
						...variants(legacy, true, false),
						...variants(legacy, false, false),
					);
					return clips.map((clip) => speechKey("bulbul", clip));
				}),
			),
		];
	});
	// Use deterministic keys even for jobs interrupted before finish. Repeating
	// withdrawal retries deletion while the durable publication gate stays shut.
	let failed = false;
	for (const key of clips) {
		try {
			await (key.startsWith("live/") ? liveStore : store).remove(key);
		} catch {
			failed = true;
		}
	}
	if (failed) throw new Error("Clip withdrawal incomplete");
}

export function developmentAudio(
	origin: string,
	env: Record<string, string | undefined>,
) {
	return (
		env.RIFFLE_AUDIO_MODE === "development" &&
		env.RIFFLE_DEEPGRAM_ENABLED === "true" &&
		!env.CI &&
		env.NODE_ENV !== "production" &&
		["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname)
	);
}

function variants(
	row: Pick<
		typeof ideas.$inferSelect,
		"id" | "hook" | "hookHi" | "editionId"
	> & { genre: string | undefined },
	current = true,
	includeOpening = true,
): Clip[] {
	const edit = current ? editorialCopy(row.id) : undefined;
	const hook = edit?.hook ?? row.hook;
	const base = {
		reelGenre: row.genre,
		idea: row.id,
		scope: "public/" + row.editionId,
	};
	return [
		{
			...base,
			locale: "en",
			text: includeOpening ? cardText(row.id, "en", hook) : hook,
		},
		{ ...base, locale: "hi", text: edit?.hookHi ?? row.hookHi },
	];
}

export async function catalogClips(db: Database) {
	const rows = await db
		.select({
			id: ideas.id,
			genre: books.genre,
			hook: ideas.hook,
			hookHi: ideas.hookHi,
			editionId: ideas.editionId,
		})
		.from(ideas)
		.innerJoin(editions, eq(ideas.editionId, editions.id))
		.innerJoin(books, eq(books.id, editions.bookId))
		.innerJoin(manifests, eq(manifests.editionId, editions.id))
		.where(
			and(
				eq(ideas.published, true),
				eq(editions.published, true),
				eq(editions.original, true),
				sql`${manifests.metadata}->>'id' = ${editions.id}`,
				sql`${manifests.metadata}->>'depth' = ${editions.depth}`,
				sql`length(trim(${manifests.metadata}->'review'->>'by'))>0`,
				sql`${manifests.metadata}->'rights' @> '{"narrate":true,"translate":true,"distribute":true,"excerpt":true}'::jsonb`,
				sql`(${editions.depth}='excerpt' or ${manifests.metadata}->'rights' @> '{"full":true}'::jsonb)`,
			),
		)
		.orderBy(ideas.id);
	return rows.flatMap((row) => variants(row));
}
export async function resolveClip(
	db: Database,
	ideaId: string,
	locale: Clip["locale"],
	translating = false,
) {
	return db.transaction((tx) => approved(tx, { ideaId, locale }, translating));
}
