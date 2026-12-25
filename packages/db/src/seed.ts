import { allStories, bookOrder } from "@riffle/core/catalog";
import { translations } from "@riffle/core/hindi";
import type { Database } from "./index";
import { books, editions, ideas } from "./schema";
export async function seed(db: Database) {
	await db.transaction(async (tx) => {
		for (const item of allStories) {
			const { id, title, bookId, author, genre, cover, hook, access } = item;
			const editionId = bookId + "-v1";
			const hi = translations[id];
			await tx
				.insert(books)
				.values({ id: bookId, title, author, genre, cover })
				.onConflictDoNothing();
			await tx
				.insert(editions)
				.values({
					id: editionId,
					bookId,
					version: 1,
					depth: access,
					original: item.credit === "Original",
					published: true,
				})
				.onConflictDoNothing();
			await tx
				.insert(ideas)
				.values({
					id,
					editionId,
					ordinal: bookOrder(item).indexOf(item) + 1,
					chapter: "chapter" in item ? item.chapter : null,
					hook,
					hookHi: hi.hook,
					paragraphs: [...item.passage.en],
					paragraphsHi: [...hi.passage],
					published: true,
				})
				.onConflictDoNothing();
		}
	});
}
