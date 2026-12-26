import art from "./art.json";

const assets = new Map(Object.entries(art));
export function artUrl(bookId: string, kind: "covers" | "prints") {
	const key = assets.get(bookId)?.[kind];
	return key ? "https://riffle-art.tutankhaman.workers.dev/" + key : undefined;
}
