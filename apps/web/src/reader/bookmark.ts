import type { PreparedStory } from "@riffle/core/catalog";
import { currentData } from "../library/session";

export function getBookmark(story: PreparedStory) {
	const volume = currentData().history[story.bookId]?.volume;
	if (volume?.edition !== story.editionId) return;
	return { ordinal: volume.position, offset: volume.offset ?? 0 };
}

// Imported files never enter the public catalog or account activity stream.
export type PrivateBook = {
	id: string;
	bookId: string;
	editionId: string;
	title: string;
	owner: string;
	canGenerate: boolean;
	blocks: { chapter: string; text: string }[];
};
export type ReadingBook = PreparedStory | PrivateBook;
const privateKey = (owner: string, id: string) =>
	"riffle:private-position:" + owner + ":" + id;
export function privatePosition(book: PrivateBook) {
	try {
		const saved = JSON.parse(
			localStorage.getItem(privateKey(book.owner, book.id)) ?? "null",
		);
		if (
			Number.isInteger(saved?.ordinal) &&
			book.blocks[saved.ordinal] &&
			Number.isInteger(saved.offset) &&
			saved.offset >= 0 &&
			saved.offset < book.blocks[saved.ordinal]!.text.length
		)
			return { ordinal: Number(saved.ordinal), offset: Number(saved.offset) };
	} catch {
		/* Private browsing can disable local storage. */
	}
}
export function storePrivate(
	owner: string,
	id: string,
	position?: { ordinal: number; offset: number },
) {
	try {
		const key = privateKey(owner, id);
		if (position) localStorage.setItem(key, JSON.stringify(position));
		else localStorage.removeItem(key);
	} catch {
		/* The book remains readable when storage is unavailable. */
	}
}
