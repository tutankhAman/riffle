import positions from "../../../../.catalog-cache/continuations.json" with {
	type: "json",
};

// Zero-based source block and UTF-16 index of the first unread character.
// Only the reader asks for this window. Never include source text in the feed.
const anchors = new Map(Object.entries(positions));
export function continuationPosition(id: string) {
	return anchors.get(id);
}
export function continuation(id: string, lines: string[]) {
	const point = continuationPosition(id);
	if (!point || !lines.length) return;
	const paragraphs: string[] = [];
	let length = 0;
	for (const text of lines) {
		const line = paragraphs.length ? text : text.slice(point.offset);
		if (!line.trim()) throw Error("Invalid continuation for " + id);
		paragraphs.push(line);
		length += line.length;
		if (length >= 480 || paragraphs.length === 5) break;
	}
	return {
		...point,
		paragraphs,
		next:
			lines.length > paragraphs.length ? point.block + paragraphs.length : null,
	};
}

// A card may begin in either of the two paragraphs before its continuation.
// Match against the known ending so repeated quotations cannot move the anchor.
export function excerptStart(id: string, excerpt: string, window: string[]) {
	const end = continuationPosition(id);
	if (!end) return;
	const previous = Math.min(2, end.block);
	const last = window[previous];
	if (!last) return;
	const prefix = [...window.slice(0, previous), last.slice(0, end.offset)].join(
		" ",
	);
	if (!prefix.endsWith(excerpt + " ")) return;
	let offset = prefix.length - excerpt.length - 1;
	for (let i = 0; i <= previous; i++) {
		const length = window[i]!.length;
		if (offset < length) return { block: end.block - previous + i, offset };
		offset -= length + 1;
	}
}
