import { test, expect } from "bun:test";
import { eq } from "drizzle-orm";
import { digest } from "@riffle/core/edition";
import { connect, tables } from "@riffle/db";
import { publish } from "@riffle/db/prepared";
import { createApp } from "../src/app";
import { directory } from "../src/directory";
const { books, editions, manifests, supports, segments, ideas } = tables;

test("source totals count each segment once and every public route rechecks prepared rights", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url, 1);
	const origin = "http://localhost:4173";
	const app = createApp(db, origin, crypto.randomUUID() + crypto.randomUUID());
	const bookId = crypto.randomUUID();
	const id = bookId + "-v1";
	const blocks = [
		"A bell 🔔 rang.",
		"An uncurated page.",
		"A clock ticked.",
	].map((text, i) => ({
		id: id + "-s" + i,
		chapter: "Page " + i,
		page: null,
		text,
	}));
	const body = {
		id,
		bookId,
		schema: 1,
		version: 1,
		title: "A test of time",
		author: "Tester",
		depth: "complete",
		genre: "fiction",
		rights: {
			full: true,
			excerpt: true,
			distribute: true,
			translate: true,
			narrate: false,
		},
		provenance: "Original fixture",
		blocks,
		sourceHash: digest(blocks),
		ideas: [
			{ block: 2, quote: "ticked" },
			{ block: 0, quote: "rang" },
			{ block: 0, quote: "bell" },
		].map((part, i) => ({
			...part,
			id: id + "-" + i,
			hook: "Which word?",
			hookHi: "कौन सा शब्द?",
			reveal: part.quote,
			prompt: "Name the word.",
			answer: part.quote,
			topic: "Sound",
		})),
	};
	const read = (path: string) =>
		app.handle(new Request(origin + "/v1/" + path));
	const volume = "editions/" + id + "/volume?start=1&idea=" + id + "-0";
	const routes = [
		"books/" + bookId,
		"editions/" + id + "/text",
		"editions/" + id + "/reader?idea=" + id + "-0&paragraph=1",
		volume,
	];
	const hidden = async () => {
		expect(await directory(db, { books: [bookId] })).toEqual([]);
		for (const path of routes) expect((await read(path)).status).toBe(404);
	};
	const where = eq(manifests.editionId, id);
	try {
		await publish(db, [
			{ ...body, review: { by: "Editor", hash: digest(body) } },
		]);
		expect((await (await read(volume)).json()).blocks[0].text).toBe(
			"An uncurated page.",
		);
		const compressed = await app.handle(
			new Request(origin + "/v1/directory", {
				headers: { "accept-encoding": "br, gzip" },
			}),
		);
		expect(compressed.headers.get("content-encoding")).toBe("gzip");
		expect(compressed.headers.get("vary")).toContain("Accept-Encoding");
		expect(
			JSON.parse(
				new TextDecoder().decode(Bun.gunzipSync(await compressed.bytes())),
			),
		).toEqual(await (await read("directory")).json());
		const tag = compressed.headers.get("etag")!;
		expect(tag).toContain(compressed.headers.get("x-catalog-revision")!);
		const validate = () =>
			app.handle(
				new Request(origin + "/v1/directory", {
					headers: { "if-none-match": tag, "accept-encoding": "gzip" },
				}),
			);
		expect((await validate()).status).toBe(304);
		const rows = await directory(db, { ideas: [id + "-0"] });
		const ordered = [id + "-2", id + "-1", id + "-0"];
		expect(rows.map((r) => r.id)).toEqual(ordered);
		expect(rows.map((r) => r.sourceOrdinal)).toEqual([0, 0, 2]);
		expect(rows.map((r) => r.weight)).toEqual([14, 14, 15]);
		expect(rows.map((r) => r.totalWeight)).toEqual([47, 47, 47]);
		expect(rows.every((r) => r.bookSize === 3)).toBe(true);
		for (const path of routes) expect((await read(path)).status).toBe(200);
		const text = (await (await read(routes[1]!)).json()) as { id: string }[];
		expect(text.map((r) => r.id)).toEqual(ordered);
		for (const row of text) expect(row).not.toHaveProperty("setup");
		const [stored] = await db.select().from(manifests).where(where);
		if (!stored) throw new Error("Missing test edition");
		for (const key of ["distribute", "translate", "excerpt", "full"] as const) {
			const metadata = {
				...stored.metadata,
				rights: { ...stored.metadata.rights, [key]: false },
			};
			await db.update(manifests).set({ metadata }).where(where);
			await hidden();
			const refreshed = await validate();
			expect(refreshed.status).toBe(200);
			expect(refreshed.headers.get("etag")).not.toBe(tag);
			expect(
				new TextDecoder().decode(Bun.gunzipSync(await refreshed.bytes())),
			).not.toContain(bookId);
		}
		await db.update(manifests).set({ metadata: stored.metadata }).where(where);
		await db
			.update(editions)
			.set({ published: false })
			.where(eq(editions.id, id));
		await hidden();
	} finally {
		try {
			await db.transaction(async (tx) => {
				await tx.delete(supports).where(eq(supports.editionId, id));
				await tx.delete(ideas).where(eq(ideas.editionId, id));
				await tx.delete(segments).where(eq(segments.editionId, id));
				await tx.delete(manifests).where(where);
				await tx.delete(editions).where(eq(editions.id, id));
				await tx.delete(books).where(eq(books.id, bookId));
			});
		} finally {
			await db.$client.close();
		}
	}
});
