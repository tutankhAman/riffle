import { test, expect } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { digest } from "@riffle/core/edition";
import { connect, tables } from "../src/index";
import { loadCatalog, publish } from "../src/prepared";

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
		expect(
			(
				await db
					.select({ id: supports.ideaId })
					.from(supports)
					.where(inArray(supports.ideaId, cardIds))
			).length,
		).toBe(cardIds.length);
		const first = records[0]!;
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
				).sort(),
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
