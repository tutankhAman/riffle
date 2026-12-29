import { test, expect } from "bun:test";
import { eq, inArray, sql } from "drizzle-orm";
import { connect, tables, type Database } from "@riffle/db";
import { claim, finish } from "@riffle/db/jobs";
import { speechKey, type Clip } from "@riffle/ai/speech";
import type { Store } from "@riffle/infrastructure";
import { requestClip, runClip, withdraw } from "@riffle/media/jobs";

const { books, editions, manifests, ideas, jobs, outbox, synthesis } = tables;

class MemoryStore implements Store {
	files = new Map<string, Uint8Array>();
	beforeWrite?: () => Promise<void>;
	async get(key: string) {
		return this.files.get(key) ?? null;
	}
	async put(key: string, bytes: Uint8Array, type: string) {
		expect(type).toBe("audio/mpeg");
		await this.beforeWrite?.();
		this.files.set(key, bytes);
	}
	async remove(key: string) {
		this.files.delete(key);
	}
}

type Fixture = {
	db: Database;
	ideaId: string;
	editionId: string;
	store: MemoryStore;
};
async function fixture(run: (f: Fixture) => Promise<void>) {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw new Error("Use isolated test database");
	const db = connect(url);
	const bookId = crypto.randomUUID();
	const editionId = bookId + "-v1";
	const ideaId = bookId + "-idea";
	const title = "Paper";
	try {
		await db.transaction(async (tx) => {
			await tx.insert(books).values({
				id: bookId,
				title,
				author: "Tester",
				cover: "/cover.svg",
				genre: "science",
			});
			await tx.insert(editions).values({
				id: editionId,
				bookId,
				version: 1,
				depth: "complete",
				published: true,
				original: true,
			});
			await tx.insert(manifests).values({
				editionId,
				metadata: {
					schema: 1,
					id: editionId,
					bookId,
					version: 1,
					title,
					author: "Tester",
					genre: "science",
					depth: "complete",
					provenance: "Test fixture",
					rights: {
						distribute: true,
						narrate: true,
						excerpt: true,
						translate: true,
						full: true,
					},
					review: { by: "Tester", hash: "a".repeat(64) },
					sourceHash: "b".repeat(64),
				},
			});
			await tx.insert(ideas).values({
				id: ideaId,
				editionId,
				ordinal: 1,
				published: true,
				hook: "Why paper?",
				hookHi: "कागज़ क्यों?",
				paragraphs: ["A private detail."],
				paragraphsHi: [],
			});
		});
		await run({ db, ideaId, editionId, store: new MemoryStore() });
	} finally {
		try {
			await db.transaction(async (tx) => {
				const ids = tx
					.select({ id: jobs.id })
					.from(jobs)
					.where(eq(jobs.editionId, editionId));
				await tx.delete(synthesis).where(eq(synthesis.ideaId, ideaId));
				await tx.delete(outbox).where(inArray(outbox.id, ids));
				await tx.delete(jobs).where(eq(jobs.editionId, editionId));
				await tx.delete(ideas).where(eq(ideas.id, ideaId));
				await tx.delete(manifests).where(eq(manifests.editionId, editionId));
				await tx
					.delete(tables.narrationAssets)
					.where(eq(tables.narrationAssets.editionId, editionId));
				await tx.delete(editions).where(eq(editions.id, editionId));
				await tx.delete(books).where(eq(books.id, bookId));
			});
		} finally {
			await db.$client.close();
		}
	}
}

test("coalesced requests speak only the approved hook and reuse stored bytes across replay", () =>
	fixture(async ({ db, ideaId, editionId, store }) => {
		const requests = await Promise.all([
			requestClip(db, ideaId, "hi"),
			requestClip(db, ideaId, "hi"),
		]);
		expect(requests.filter((r) => r.created)).toHaveLength(1);
		const [{ id, key }] = requests;
		const clip: Clip = {
			reelGenre: "science",
			locale: "hi",
			text: "कागज़ क्यों?",
			scope: "public/" + editionId,
			idea: ideaId,
		};
		expect(key).toBe(speechKey("flux", clip));
		expect(requests[1].id).toBe(id);
		expect((await requestClip(db, ideaId, "en")).id).not.toBe(id);
		const job = await claim(db, id);
		if (!job) throw new Error("Expected claimed clip");
		let calls = 0;
		const speak = async (input: Clip) => {
			calls++;
			expect(input).toEqual(clip);
			return new Uint8Array([1]);
		};
		expect(await runClip(db, job, store, speak)).toBe(key);
		expect(await runClip(db, job, store, speak)).toBe(key);
		expect(calls).toBe(1);
		const records = await db
			.select()
			.from(synthesis)
			.where(eq(synthesis.jobId, id));
		expect(records).toHaveLength(1);
		expect(records[0]).toMatchObject({
			provider: "flux",
			locale: "hi",
			ideaId,
			characters: [...clip.text].length,
		});
		expect(await finish(db, job, { output: key })).toBe(true);
		expect((await requestClip(db, ideaId, "hi")).created).toBe(false);
		await withdraw(db, editionId, store);
		expect(store.files.size).toBe(0);
		expect(
			await db
				.select()
				.from(outbox)
				.innerJoin(jobs, eq(outbox.id, jobs.id))
				.where(eq(jobs.editionId, editionId)),
		).toHaveLength(0);
		await expect(requestClip(db, ideaId, "en")).rejects.toThrow();
	}));

test("rights revocation and stale leases block synthesis", () =>
	fixture(async ({ db, ideaId, editionId, store }) => {
		const { id } = await requestClip(db, ideaId, "en");
		const job = await claim(db, id);
		if (!job) throw new Error("Expected claimed clip");
		let calls = 0;
		const speak = async () => {
			calls++;
			return new Uint8Array([1]);
		};
		await expect(
			runClip(db, { ...job, lease: crypto.randomUUID() }, store, speak),
		).rejects.toThrow();
		await db
			.update(manifests)
			.set({
				metadata: sql`jsonb_set(${manifests.metadata},'{rights,narrate}','false'::jsonb)`,
			})
			.where(eq(manifests.editionId, editionId));
		await expect(requestClip(db, ideaId, "en")).rejects.toThrow();
		await expect(runClip(db, job, store, speak)).rejects.toThrow();
		expect(calls).toBe(0);
	}));

for (const stage of ["synthesis", "upload"]) {
	test(
		"withdrawal during " +
			stage +
			" prevents publication and removes racing uploads",
		() =>
			fixture(async ({ db, ideaId, editionId, store }) => {
				const { id } = await requestClip(db, ideaId, "en");
				const job = await claim(db, id);
				if (!job) throw new Error("Expected claimed clip");
				const revoke = () => withdraw(db, editionId, store);
				if (stage === "upload") store.beforeWrite = revoke;
				await expect(
					runClip(db, job, store, async () => {
						if (stage === "synthesis") await revoke();
						return new Uint8Array([1]);
					}),
				).rejects.toThrow();
				expect(store.files.size).toBe(0);
				expect(await finish(db, job, { output: "stale" })).toBe(false);
				expect(
					(await db.select().from(jobs).where(eq(jobs.id, id)))[0]?.status,
				).toBe("withdrawn");
				expect(
					await db.select().from(synthesis).where(eq(synthesis.jobId, id)),
				).toHaveLength(1);
			}),
	);
}

test("cleanup failures leave the edition unpublished and withdrawal can retry deletion", () =>
	fixture(async ({ db, ideaId, editionId, store }) => {
		const { id, key } = await requestClip(db, ideaId, "en");
		const job = await claim(db, id);
		if (!job) throw new Error("Expected claimed clip");
		const output = await runClip(
			db,
			job,
			store,
			async () => new Uint8Array([1]),
		);
		expect(await finish(db, job, { output })).toBe(true);
		const remove = store.remove.bind(store);
		store.remove = async () => {
			throw new Error("Storage offline");
		};
		await expect(withdraw(db, editionId, store)).rejects.toThrow(
			"Clip withdrawal incomplete",
		);
		await expect(requestClip(db, ideaId, "en")).rejects.toThrow(
			"Clip unavailable",
		);
		expect(store.files.has(key)).toBe(true);
		store.remove = remove;
		await withdraw(db, editionId, store);
		expect(store.files.has(key)).toBe(false);
	}));

test("withdrawing a reviewed edition purges both release languages even without a development job", () =>
	fixture(async ({ db, ideaId, editionId, store }) => {
		for (const locale of ["en", "hi"] as const) {
			for (const reelGenre of [undefined, "science"]) {
				const key = speechKey("bulbul", {
					reelGenre,
					locale,
					text: locale === "en" ? "Why paper?" : "कागज़ क्यों?",
					idea: ideaId,
					scope: "public/" + editionId,
				});
				store.files.set(key, new Uint8Array([1]));
			}
		}
		await withdraw(db, editionId, store);
		expect(store.files.size).toBe(0);
	}));

test("withdrawal purges on-demand hooks and audiobook segments from the private store", () =>
	fixture(async ({ db, editionId, store }) => {
		const live = new MemoryStore();
		for (const key of ["live/bulbul/a.mp3", "live/flux/b.mp3"]) {
			live.files.set(key, new Uint8Array([1]));
			await db
				.insert(tables.narrationAssets)
				.values({ key, editionId, reservedUntil: new Date() });
		}
		await withdraw(db, editionId, store, live);
		expect(live.files.size).toBe(0);
	}));
