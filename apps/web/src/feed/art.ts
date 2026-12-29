import { variantPath } from "./variants";
import art from "./art.json";
import { mediaOrigin } from "../mediaOrigin";

const assets = new Map(Object.entries(art));
export function artUrl(bookId: string, kind: "covers" | "prints") {
	const entry = assets.get(bookId);
	if (!entry) return;
	return mediaOrigin + "/" + entry[kind];
}

export function previewUrl(bookId: string, kind: "covers" | "prints") {
	if (
		import.meta.env.PROD &&
		import.meta.env.VITE_RIFFLE_CATALOG === "true" &&
		assets.has(bookId)
	) {
		const path = variantPath(bookId, kind);
		if (path) return "/" + path;
	}
}
