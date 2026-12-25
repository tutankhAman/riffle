import { epub } from "./epub";
import {
	Book,
	maxInput,
	maxPages,
	maxScans,
	maxScanBytes,
	normalize,
} from "./limits";

const bytes = await Bun.stdin.bytes();
const book = new Book();
const scans: { page: number; pdf?: string }[] = [];
const heading =
	/^(?:(?:chapter|part|book|अध्याय|भाग|खंड)\s+(?:\p{Nd}+|[IVXLCDM]+)|(?:chapter|part|book)\s+(?:one|two|three|four|five|six|seven|eight|nine|ten))$/iu;

function plainText() {
	const source = new TextDecoder("utf8", { fatal: true }).decode(bytes);
	if (source.trimStart().startsWith("%PDF-")) throw Error();
	let chapter = "Opening";
	let lines: string[] = [];
	function flush() {
		if (lines.length) book.add(chapter, lines.join(" "));
		lines = [];
	}
	for (const raw of source.split(/\r\n?|\n/)) {
		const line = normalize(raw);
		// Normalize already collapsed whitespace. Match only the heading prefix.
		const prefix =
			line.length <= 500 ? line.split(/[:.—–-]/, 1)[0]?.trimEnd() : undefined;
		if (!line || (prefix && heading.test(prefix))) {
			flush();
			if (line) chapter = line;
		} else lines.push(line);
	}
	flush();
}

async function pdf() {
	if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw Error();
	const { getDocument, OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
	const images = new Set<number>([
		OPS.paintImageXObject,
		OPS.paintInlineImageXObject,
		OPS.paintImageXObjectRepeat,
		OPS.paintInlineImageXObjectGroup,
		OPS.paintImageMaskXObject,
	]);
	const task = getDocument({
		data: bytes,
		verbosity: 0,
		useSystemFonts: false,
		disableFontFace: true,
		stopAtErrors: true,
	});
	try {
		const doc = await task.promise;
		if (doc.numPages > maxPages) throw Error();
		let volume = 0;
		for (let page = 1; page <= doc.numPages; page++) {
			const current = await doc.getPage(page);
			const content = await current.getTextContent();
			const text = content.items
				.map((i) => ("str" in i ? i.str + (i.hasEOL ? " " : "") : ""))
				.join("")
				.trim();
			const sparse =
				!text ||
				/^(?:page\s*)?\p{Nd}+(?:\s*(?:of|\/)\s*\p{Nd}+)?$/iu.test(text);
			if (
				sparse &&
				(await current.getOperatorList()).fnArray.some((op: number) =>
					images.has(op),
				)
			) {
				if (scans.length >= maxScans) throw Error();
				const scan: { page: number; pdf?: string } = { page };
				if (process.argv[3] === "ocr") {
					const data = await doc.extractPages([
						{ document: null, includePages: [page - 1] },
					]);
					volume += data.length;
					if (volume > maxScanBytes || data.length > maxInput) throw Error();
					scan.pdf = Buffer.from(data).toString("base64");
				}
				scans.push(scan);
			} else if (text) book.add("Page " + page, text, page);
			current.cleanup();
		}
	} finally {
		await task.destroy();
	}
}

switch (process.argv[2]) {
	case "txt":
		plainText();
		break;
	case "epub":
		epub(bytes, book.add.bind(book));
		break;
	case "pdf":
		await pdf();
		break;
	default:
		throw Error();
}
if (!book.blocks.length && !scans.length) throw Error();
process.stdout.write(JSON.stringify({ scans, blocks: book.blocks }));
