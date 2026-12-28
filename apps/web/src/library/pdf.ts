import { getDocument, GlobalWorkerOptions, OPS } from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

export function openPdf(data: ArrayBuffer) {
	GlobalWorkerOptions.workerSrc = worker;
	return getDocument({
		data,
		maxImageSize: 16000000,
		useWasm: false,
		useWorkerFetch: true,
		wasmUrl: new URL(
			import.meta.env.DEV ? "/node_modules/pdfjs-dist/wasm/" : "/assets/",
			location.origin,
		).href,
	});
}

const pictures = new Set<number>([
	OPS.paintImageXObject,
	OPS.paintInlineImageXObject,
	OPS.paintImageXObjectRepeat,
	OPS.paintInlineImageXObjectGroup,
	OPS.paintImageMaskXObject,
]);
export async function hasPictures(page: import("pdfjs-dist").PDFPageProxy) {
	return (await page.getOperatorList()).fnArray.some((op: number) =>
		pictures.has(op),
	);
}

async function scanCandidate(page: import("pdfjs-dist").PDFPageProxy) {
	if (!(await hasPictures(page))) return false;
	const box = page.getViewport({ scale: 1 });
	const viewport = page.getViewport({
		scale: 192 / Math.max(box.width, box.height),
	});
	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil(viewport.width);
	canvas.height = Math.ceil(viewport.height);
	await page.render({ canvas, viewport, recordImages: true }).promise;
	const c = page.imageCoordinates as ArrayLike<number> | null;
	if (!c) return false;
	for (let i = 0; i + 5 < c.length; i += 6) {
		const area = Math.abs(
			(c[i + 2]! - c[i]!) * (c[i + 5]! - c[i + 1]!) -
				(c[i + 4]! - c[i]!) * (c[i + 3]! - c[i + 1]!),
		);
		if (area >= 0.35) return true;
	}
	return false;
}

// Keep original one-based page references even when blank pages are skipped.
export async function indexPdf(
	file: File,
	signal: AbortSignal,
	progress: (n: number, total: number) => void,
) {
	if (file.size > 16777216) throw Error("Oversized PDF");
	const data = await file.arrayBuffer();
	signal.throwIfAborted();
	const task = openPdf(data);
	task.onPassword = () => {
		void task.destroy();
	};
	const cancel = () => {
		void task.destroy();
	};
	signal.addEventListener("abort", cancel);
	try {
		const pdf = await task.promise;
		if (pdf.numPages > 1000) throw Error("Too many pages");
		const pages: (string | null)[] = [];
		let scans = 0,
			size = 0,
			digital = 0;
		for (let n = 1; n <= pdf.numPages; n++) {
			signal.throwIfAborted();
			const page = await pdf.getPage(n);
			try {
				const content = await page.getTextContent();
				const text = content.items
					.map((i) => ("str" in i ? i.str + (i.hasEOL ? " " : "") : ""))
					.join("")
					.replace(/\s+/gu, " ")
					.trim();
				size += text.length;
				if (size > 3800000 || text.length > 96000)
					throw Error("Oversized text");
				const sparse =
					!text ||
					/^(?:page\s*)?\p{Nd}+(?:\s*(?:of|\/)\s*\p{Nd}+)?$/iu.test(text);
				if (sparse && (await scanCandidate(page))) {
					pages.push(null);
					scans++;
				} else {
					pages.push(sparse ? "" : text);
					if (!sparse) digital++;
				}
				if (n % 10 === 0) progress(n, pdf.numPages);
			} finally {
				page.cleanup();
			}
		}
		const json = JSON.stringify(pages);
		if ((!digital && !scans) || new Blob([json]).size > 3800000)
			throw Error("Invalid PDF index");
		const lang = (await pdf.getMetadata().catch(() => null))?.info as
			| { Language?: string }
			| undefined;
		const sample = json.slice(0, 30000);
		const language =
			/^hi\b/i.test(lang?.Language ?? "") ||
			(sample.match(/[\u0900-\u097f]/g)?.length ?? 0) >
				(sample.match(/[a-z]/gi)?.length ?? 0)
				? "hi-IN"
				: "en-IN";
		return { json, scans, digital, language };
	} finally {
		signal.removeEventListener("abort", cancel);
		await task.destroy();
	}
}
