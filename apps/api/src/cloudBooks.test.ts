import { expect, test } from "bun:test";
import { PDFDocument } from "pdf-lib";
import { parseBatch, readLocal } from "./cloudBooks";
test("Document AI splits at 20 pages without dropping the last page", async () => {
	const pdf = await PDFDocument.create();
	for (let i = 0; i < 21; i++) pdf.addPage([200 + i, 300]);
	const data = await pdf.save();
	for (const start of [0, 20]) {
		const { form, length, count } = await parseBatch(data, start, "hi-IN");
		expect(length).toBe(21);
		expect(count).toBe(start ? 1 : 20);
		expect(form.get("language")).toBe("hi-IN");
		const part = await PDFDocument.load(
			await (form.get("file") as Blob).arrayBuffer(),
		);
		expect(part.getPageCount()).toBe(count);
		expect(part.getPage(0).getWidth()).toBe(200 + start);
	}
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
