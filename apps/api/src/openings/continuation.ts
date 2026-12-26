import positions from "../../../../catalog/continuations.json" with {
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
