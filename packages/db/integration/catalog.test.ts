import { test, expect } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { digest } from "@riffle/core/edition";
import { connect, tables } from "../src/index";
import { loadCatalog, publish, publishCatalog } from "../src/prepared";

test("publication is atomic, immutable and safe to replay after withdrawal", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw new Error("Use an isolated _test database");
	const db = connect(url);
	const { books, editions, ideas, segments, supports, manifests, readers } =
		tables;
	try {
		const records = await loadCatalog();
		const start = await db.select().from(readers).orderBy(readers.userId);
		await publish(db, records);
		expect(await publish(db, records)).toBe(0);
		expect(await db.select().from(readers).orderBy(readers.userId)).toEqual(
			start,
		);
		const cardIds = records.flatMap((r) => r.ideas.map((i) => i.id));
		const spans = await db
			.select({
				id: supports.ideaId,
				content: segments.content,
				start: supports.start,
				end: supports.end,
			})
			.from(supports)
			.innerJoin(
				segments,
				and(
					eq(segments.editionId, supports.editionId),
					eq(segments.ordinal, supports.ordinal),
				),
			)
			.where(inArray(supports.ideaId, cardIds));
		const quotes = new Map(
			spans.map((row) => [row.id, row.content.slice(row.start, row.end)]),
		);
		expect(quotes.size).toBe(cardIds.length);
		for (const record of records)
			for (const idea of record.ideas)
				expect(quotes.get(idea.id)).toBe(idea.quote);
		const first = records[0]!;
		const other = records[1]!;
		await expect(
			db
				.update(supports)
				.set({ editionId: other.id })
				.where(eq(supports.ideaId, first.ideas[0]!.id)),
		).rejects.toThrow();
		const { review, ...body } = first;
		const changed = { ...body, title: "Changed" };
		await expect(
			publish(db, [
				{ ...changed, review: { ...review, hash: digest(changed) } },
			]),
		).rejects.toThrow("new version");
		const bookId = "probe-" + crypto.randomUUID();
		const id = bookId + "-v1";
		const draft = { ...body, bookId, id };
		const probe = { ...draft, review: { ...review, hash: digest(draft) } };
		await expect(publish(db, [probe])).rejects.toThrow();
		expect(
			await db.select().from(books).where(eq(books.id, bookId)),
		).toHaveLength(0);
		const clean = {
			...draft,
			ideas: draft.ideas.map((idea, i) => ({ ...idea, id: id + "-" + i })),
		};
		const record = { ...clean, review: { ...review, hash: digest(clean) } };
		try {
			expect(
				(
					await Promise.all([publish(db, [record]), publish(db, [record])])
				).sort((a, b) => a - b),
			).toEqual([0, 1]);
			await db
				.update(editions)
				.set({ published: false })
				.where(eq(editions.id, id));
			expect(await publish(db, [record])).toBe(0);
			expect(
				(await db.select().from(editions).where(eq(editions.id, id)))[0]
					?.published,
			).toBe(false);
		} finally {
			await db.transaction(async (tx) => {
				for (const table of [supports, segments, ideas, manifests])
					await tx.delete(table).where(eq(table.editionId, id));
				await tx.delete(editions).where(eq(editions.id, id));
				await tx.delete(books).where(eq(books.id, bookId));
			});
		}
	} finally {
		await db.$client.close();
	}
});

test("only catalog replay withdraws superseded titles and retains their editions", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw new Error("Use an isolated _test database");
	const db = connect(url);
	const { books, editions } = tables;
	const bookId = "the-rain-yard";
	const id = bookId + "-v1";
	const where = eq(editions.id, id);
	const [current] = await loadCatalog();
	if (!current) throw Error("Missing catalog");
	const { review, ...body } = current;
	const legacy = { ...body, id, bookId };
	const retired = { ...legacy, review: { ...review, hash: digest(legacy) } };
	const published = async () =>
		(
			await db
				.select({ published: editions.published })
				.from(editions)
				.where(where)
		)[0]?.published;
	const original = await published();
	const created = await db
		.insert(books)
		.values({
			id: bookId,
			title: "The Rain Yard",
			author: "Riffle",
			genre: "science",
			cover: "/cover.svg",
		})
		.onConflictDoNothing()
		.returning({ id: books.id });
	try {
		if (original === undefined)
			await db.insert(editions).values({
				id,
				bookId,
				version: 1,
				depth: "complete",
				original: true,
				published: true,
			});
		else if (!original)
			await db.update(editions).set({ published: true }).where(where);
		await publish(db, [current]);
		expect(await published()).toBe(true);
		await expect(publish(db, [retired])).rejects.toThrow("Retired edition");
		await expect(publish(db, [current, retired])).rejects.toThrow(
			"Retired edition",
		);
		expect(await published()).toBe(true);
		await publishCatalog(db);
		expect(await publishCatalog(db)).toBe(0);
		expect(await published()).toBe(false);
	} finally {
		if (original === undefined) await db.delete(editions).where(where);
		else await db.update(editions).set({ published: original }).where(where);
		if (created.length) await db.delete(books).where(eq(books.id, bookId));
		await db.$client.close();
	}
});
