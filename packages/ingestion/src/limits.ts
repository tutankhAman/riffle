export type Block = {
	text: string;
	chapter: string;
	page: number | null;
	ocr?: true;
};
export const maxInput = 16 * 1024 * 1024;
export const maxPages = 1000;
export const maxScans = 50;
export const maxScanBytes = 24 * 1024 * 1024;

export function normalize(text: string) {
	if (/[\p{Cc}\p{Cs}]/u.test(text.replace(/[\n\r\t\f]/g, "")))
		throw Error("Unsupported text");
	return text.normalize("NFC").replace(/\s+/gu, " ").trim();
}

export class Book {
	readonly blocks: Block[] = [];
	private size = 0;
	add(chapter: string, text: string, page: number | null = null, ocr = false) {
		if (typeof chapter !== "string" || typeof text !== "string")
			throw Error("Invalid text block");
		chapter = normalize(chapter);
		text = normalize(text);
		if (!text) {
			if (ocr) throw Error("Empty OCR result");
			return;
		}
		this.size += chapter.length + text.length;
		if (
			!chapter ||
			this.size > 5_000_000 ||
			this.blocks.length >= 50000 ||
			chapter.length > 500 ||
			text.length > 96000
		)
			throw Error("Invalid or oversized document");
		this.blocks.push(
			ocr ? { chapter, text, page, ocr: true } : { chapter, text, page },
		);
	}
}
