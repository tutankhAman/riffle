import { expect, test } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { analyze, promptVersion } from "@riffle/ai/analysis";
import { digest, validateEdition } from "@riffle/core/edition";
import { connect, tables, type Database } from "@riffle/db";
import { claim, dispatched, finish } from "@riffle/db/jobs";
import { publish } from "@riffle/db/prepared";
import type { Store } from "@riffle/infrastructure";
import { tick, type Job } from "../src/loop";
import {
	submit,
	review,
	propose,
	approve,
	run,
	getJob,
	hashBytes,
	type Services,
} from "../src/process";

const { books, editions, ideas, manifests, segments, supports, jobs, outbox } =
	tables;
const metadata = {
	bookId: crypto.randomUUID(),
	version: 1,
	title: "The Gate",
	author: "Test Writer",
	genre: "fiction",
	depth: "complete",
	provenance: "Original test story",
	analysisAllowed: true,
	rights: {
		excerpt: true,
		full: true,
		narrate: true,
		translate: true,
		distribute: true,
	},
};
const editionId = metadata.bookId + "-v1";
const first = "The night watchman shut his notebook.";
const selected = "Behind the gate, a small bell rang twice.";
const bytes = new TextEncoder().encode(
	"Chapter 1\n\n" + first + "\n\nChapter 2\n\n" + selected,
);
const idea = {
	block: 0,
	quote: "a small bell rang twice",
	hook: "What rang behind the gate?",
	hookHi: "फाटक के पीछे क्या बजा?",
	reveal: "A small bell rang twice.",
	topic: "Sound",
	prompt: "What made the sound behind the gate?",
	answer: "A small bell.",
};
class MemoryStore implements Store {
	files = new Map<string, Uint8Array>();
	async get(key: string) {
		return this.files.get(key)?.slice() ?? null;
	}
	async put(key: string, data: Uint8Array) {
		this.files.set(key, data.slice());
	}
	async remove(key: string) {
		this.files.delete(key);
	}
}

test("forged upload bytes and altered processing metadata fail before parsing or analysis", async () => {
	const privateStore = new MemoryStore();
	const mediaStore = new MemoryStore();
	const db = new Proxy({} as Database, {
		get() {
			throw new Error("Unexpected database access");
		},
	});
	const s = { db, privateStore, mediaStore };
	await expect(
		submit(s, "txt", bytes, { ...metadata, analysisAllowed: false }),
	).rejects.toThrow();
	await expect(
		submit(s, "txt", bytes, {
			...metadata,
			rights: { ...metadata.rights, full: false },
		}),
	).rejects.toThrow();
	expect(privateStore.files.size).toBe(0);
	const data = { meta: metadata, format: "txt", hash: hashBytes(bytes) };
	const job: Job = {
		id: digest(data),
		kind: "parse",
		editionId,
		input: JSON.stringify(data),
		lease: crypto.randomUUID(),
		status: "running",
		attempts: 1,
		available: new Date(),
		createdAt: new Date(),
		updatedAt: new Date(),
		output: null,
		error: null,
	};
	const noAnalysis = async () => {
		throw new Error("Unexpected provider call");
	};
	const key = "inputs/" + data.hash;
	await privateStore.put(key, new Uint8Array([1]));
	await expect(run(s, job, noAnalysis)).rejects.toThrow("invalid_input");
	await privateStore.put(key, bytes);
	await expect(
		run(s, { ...job, editionId: "swapped-v1" }, noAnalysis),
	).rejects.toThrow("invalid_input");
	const forged = JSON.stringify({
		...data,
		meta: { ...metadata, title: "Swapped title" },
	});
	await expect(run(s, { ...job, input: forged }, noAnalysis)).rejects.toThrow(
		"invalid_input",
	);
	expect([...privateStore.files.keys()]).toEqual([key]);
	expect(mediaStore.files.size).toBe(0);
});

// Restrict polling to this test's outbox row so concurrently running workers
// cannot consume one another's fixtures.
async function processOne(s: Services, id: string, fixture: typeof analyze) {
	const deliveries: string[] = [];
	const acknowledgments: string[] = [];
	const queue = {
		async publish(jobId: string) {
			deliveries.push(jobId);
		},
		async pull() {
			return deliveries.map((jobId) => ({
				jobId,
				leaseId: "test-lease",
				attempts: 1,
			}));
		},
		async ack(lease: string) {
			acknowledgments.push(lease);
		},
	};
	const repository = {
		claim,
		finish,
		dispatched,
		pending: async (db: Database) =>
			db.select({ id: outbox.id }).from(outbox).where(eq(outbox.id, id)),
	};
	expect(
		await tick(s.db, (job) => run(s, job, fixture), queue, repository),
	).toBe(true);
	expect(deliveries).toEqual([id]);
	expect(id).toMatch(/^[a-f0-9]{64}$/);
	expect(acknowledgments).toEqual(["test-lease"]);
	const job = await getJob(s.db, id);
	expect(job.status).toBe("ready");
	expect(job.output).toMatch(/^results\/[a-f0-9]{64}\.json$/);
	expect(JSON.stringify(job)).not.toContain(first);
	expect(JSON.stringify(job)).not.toContain(selected);
	expect(await repository.pending(s.db)).toHaveLength(0);
	return job.output!;
}

async function cleanup(db: Database) {
	await db.transaction(async (tx) => {
		const ids = tx
			.select({ id: jobs.id })
			.from(jobs)
			.where(eq(jobs.editionId, editionId));
		await tx.delete(outbox).where(inArray(outbox.id, ids));
		await tx.delete(jobs).where(eq(jobs.editionId, editionId));
		await tx.delete(supports).where(eq(supports.editionId, editionId));
		await tx.delete(ideas).where(eq(ideas.editionId, editionId));
		await tx.delete(segments).where(eq(segments.editionId, editionId));
		await tx.delete(manifests).where(eq(manifests.editionId, editionId));
		await tx.delete(editions).where(eq(editions.id, editionId));
		await tx.delete(books).where(eq(books.id, metadata.bookId));
	});
}

test("a private upload becomes a reviewed, traceable edition only after approval and publishes once", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw new Error("Use isolated test database");
	const db = connect(url);
	const privateStore = new MemoryStore();
	const mediaStore = new MemoryStore();
	const s = { db, privateStore, mediaStore };
	const blocksSent: string[][] = [];
	const fixture: typeof analyze = (options) =>
		analyze({
			...options,
			fetch: async () => {
				blocksSent.push(options.blocks);
				return Response.json({
					usage: { prompt_tokens: 79, completion_tokens: 54 },
					choices: [
						{
							finish_reason: "stop",
							message: { content: JSON.stringify({ ideas: [idea] }) },
						},
					],
				});
			},
		});
	try {
		const source = await submit(s, "txt", bytes, metadata);
		expect(await privateStore.get("inputs/" + hashBytes(bytes))).toEqual(bytes);
		await expect(propose(s, source, 1)).rejects.toThrow("review_required");
		await processOne(s, source, fixture);
		await expect(propose(s, source, 2)).rejects.toThrow("invalid_input");
		const id = await propose(s, source, 1);
		await expect(review(s, source, [id])).rejects.toThrow("review_required");
		const resultKey = await processOne(s, id, fixture);
		expect(blocksSent).toEqual([[selected]]);
		const original = await privateStore.get(resultKey);
		if (!original) throw new Error("Missing private analysis");
		await privateStore.put(resultKey, new TextEncoder().encode("{}"));
		await expect(review(s, source, [id])).rejects.toThrow("invalid_input");
		await privateStore.put(resultKey, original);
		const draft = await review(s, source, [id]);
		expect(draft.trace.proposals[0]).toMatchObject({
			source,
			model: "sarvam-105b",
			version: promptVersion,
			usage: { input: 79, output: 54 },
		});
		expect(draft.edition.ideas[0]).toMatchObject({ ...idea, block: 1 });
		await expect(publish(db, [draft.edition])).rejects.toThrow();
		const mismatched = structuredClone(draft);
		mismatched.edition.ideas[0].quote = "a bell rang three times";
		await expect(approve(s, mismatched, "Editor")).rejects.toThrow(
			"Expected one exact source quotation",
		);
		const forged = structuredClone(draft);
		forged.trace.proposals[0].usage.input = 0;
		await expect(approve(s, forged, "Editor")).rejects.toThrow("invalid_input");
		const changed = structuredClone(draft);
		changed.edition.blocks[1].text = "Substituted source";
		await expect(approve(s, changed, "Editor")).rejects.toThrow(
			"invalid_input",
		);
		await expect(approve(s, draft, " ")).rejects.toThrow();
		expect(
			[...privateStore.files.keys()].some((key) => key.startsWith("reviews/")),
		).toBe(false);
		const accepted = await approve(s, draft, "Editor");
		const record = await privateStore.get(
			"reviews/" + accepted.review.hash + ".json",
		);
		if (!record) throw new Error("Missing private review");
		const saved = JSON.parse(new TextDecoder().decode(record));
		expect(saved.trace).toEqual(draft.trace);
		expect(validateEdition(saved.accepted)).toEqual(accepted);
		expect(
			await db.select().from(editions).where(eq(editions.id, editionId)),
		).toHaveLength(0);
		expect(await publish(db, [saved.accepted])).toBe(1);
		expect(await publish(db, [accepted])).toBe(0);
		const published = await db
			.select({
				hook: ideas.hook,
				hookHi: ideas.hookHi,
				chapter: ideas.chapter,
				live: ideas.published,
				ordinal: supports.ordinal,
				start: supports.start,
				end: supports.end,
				metadata: manifests.metadata,
			})
			.from(ideas)
			.innerJoin(supports, eq(supports.ideaId, ideas.id))
			.innerJoin(manifests, eq(manifests.editionId, ideas.editionId))
			.where(eq(ideas.editionId, editionId));
		expect(published).toHaveLength(1);
		const [card] = published;
		if (!card) throw new Error("Missing published card");
		expect(card).toMatchObject({
			hook: idea.hook,
			hookHi: idea.hookHi,
			live: true,
			chapter: "Chapter 2",
			ordinal: 1,
			metadata: { review: accepted.review },
		});
		expect(selected.slice(card.start, card.end)).toBe(idea.quote);
		expect(card.metadata).not.toHaveProperty("trace");
		expect(await submit(s, "txt", bytes, metadata)).toBe(source);
		expect(await propose(s, source, 1)).toBe(id);
		expect(await claim(db, source)).toBeUndefined();
		expect(await claim(db, id)).toBeUndefined();
		expect(blocksSent).toEqual([[selected]]);
		expect(mediaStore.files.size).toBe(0);
	} finally {
		try {
			await cleanup(db);
		} finally {
			await db.$client.close();
		}
	}
});
