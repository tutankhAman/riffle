import { previewUrl } from "./art";
import art from "./art.json";
const files = new Map(Object.entries(art));
// Vite fingerprints only small derivatives. The original lives in R2.
export function illustration(bookId: string) {
	return previewUrl(bookId, "prints") ?? webpIllustration(bookId);
}
export function webpIllustration(bookId: string) {
	const entry = files.get(bookId);
	if (!entry) return;
	const file = entry.prints.slice("art/".length);
	return new URL(`./thumbs/${file}`, import.meta.url).href;
}
