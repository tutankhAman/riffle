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
