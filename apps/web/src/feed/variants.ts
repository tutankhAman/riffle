import variants from "./variants.json" with { type: "json" };

const cards = new Set<string>(variants.cards);
const originalCovers = new Set<string>(variants.originalCovers);

// Shared by the Vite emitter and the browser. A new release gets fresh URLs.
export function variantPath(bookId: string, kind: "covers" | "prints") {
	if (kind === "prints" ? !cards.has(bookId) : originalCovers.has(bookId))
		return;
	return (
		"assets/reader-" +
		bookId +
		"-" +
		variants.sha256.slice(0, 8) +
		(kind === "prints" ? ".avif" : ".webp")
	);
}
