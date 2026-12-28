import { expect, test } from "bun:test";
import { PDFDocument } from "pdf-lib";
import { indexedPdf, parseBatch, readLocal } from "./cloudBooks";
test("only selected scans leave the server with original page order", async () => {
	const pdf = await PDFDocument.create();
	for (let i = 0; i < 5; i++) pdf.addPage([200 + i, 300]);
	const data = await pdf.save();
	const index = JSON.stringify(["one", null, "", "four", null]);
	const blocks = await indexedPdf(data, index);
	expect(blocks.map((b) => b.page)).toEqual([1, 2, 4, 5]);
	const pages = blocks.flatMap((b) => (b.scan ? [b.page!] : []));
	expect(pages).toEqual([2, 5]);
	const form = await parseBatch(data, pages, "hi-IN");
	expect(form.get("language")).toBe("hi-IN");
	const part = await PDFDocument.load(
		await (form.get("file") as Blob).arrayBuffer(),
	);
	expect(part.getPages().map((p) => p.getWidth())).toEqual([201, 204]);
	for (const bad of [[], [0], [2, 2], [6], [5, 2]])
		await expect(parseBatch(data, bad, "en-IN")).rejects.toThrow();
	for (const bad of [null, "[]", "[1,2,3,4,5]"])
		await expect(indexedPdf(data, bad)).rejects.toThrow();
});
test("text and EPUB ingestion does not require OCR", async () => {
	for (const name of ["The Quiet Garden.txt", "orchard.epub"]) {
		const bytes = await Bun.file(
			import.meta.dir + "/../../web/catalog/examples/" + name,
		).bytes();
		const blocks = readLocal(name.split(".").pop()!, bytes);
		expect(blocks[0]?.text).toContain("A small bird");
	}
	expect(() => readLocal("txt", new Uint8Array([255]))).toThrow();
});
