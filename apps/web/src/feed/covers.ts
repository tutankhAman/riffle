import { artUrl, previewUrl } from "./art";
export function coverUrl(bookId: string) {
	return previewUrl(bookId, "covers") ?? artUrl(bookId, "covers");
}
