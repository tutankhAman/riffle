import { allStories, bookOrder } from "@riffle/core/catalog";
import { translations } from "@riffle/core/hindi";
import type { Database } from "./index";
import { books, editions, ideas } from "./schema";

export async function seed(db: Database) {
	const titles = [
		...new Map(allStories.map((item) => [item.bookId, item])).values(),
	];
	const works = titles.map(({ bookId, title, author, genre, cover }) => ({
		id: bookId,
		title,
		author,
		genre,
		cover,
	}));
	const versions = titles.map(({ bookId, access, credit }) => ({
		id: bookId + "-v1",
		bookId,
		version: 1,
		depth: access,
		original: credit === "Original",
		published: true,
	}));
	const cards = allStories.map((item) => {
		const hi = translations[item.id];
		if (!hi) throw new Error("Missing fixture translation");
		return {
			id: item.id,
			editionId: item.bookId + "-v1",
			ordinal: bookOrder(item).indexOf(item) + 1,
			chapter: "chapter" in item ? item.chapter : null,
			hook: item.hook,
			hookHi: hi.hook,
			paragraphs: [...item.passage.en],
			paragraphsHi: [...hi.passage],
			published: true,
		};
	});
	await db.transaction(async (tx) => {
		await tx
			.insert(books)
			.values(works)
			.onConflictDoNothing({ target: books.id });
		await tx
			.insert(editions)
			.values(versions)
			.onConflictDoNothing({ target: editions.id });
		await tx
			.insert(ideas)
			.values(cards)
			.onConflictDoNothing({ target: ideas.id });
	});
}
