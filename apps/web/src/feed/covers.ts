import { artUrl } from "./art";
export function coverUrl(bookId: string) {
	return artUrl(bookId, "covers");
}
