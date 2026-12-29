import art from "./art.json";
import { mediaOrigin } from "../mediaOrigin";

const assets = new Map(Object.entries(art));
export function artUrl(bookId: string, kind: "covers" | "prints") {
	const entry = assets.get(bookId);
	if (!entry) return;
	return mediaOrigin + "/" + entry[kind];
}
