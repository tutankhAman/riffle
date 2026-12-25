import { expect, test } from "bun:test";
import { zipSync, strToU8 } from "fflate";
import { parse, documentAI } from "./index";

test("normalizes TXT with an isolated parser and preserves chapter breaks", async () => {
	const result = await parse(
		"txt",
		strToU8("Chapter 1\r\n\r\nCafé\r\n  shut.\n\nChapter 2\n\nOpen."),
	);
	expect(result).toEqual([
		{ chapter: "Chapter 1", page: null, text: "Café shut." },
		{ chapter: "Chapter 2", page: null, text: "Open." },
	]);
});
test("EPUB follows the spine and removes active content", async () => {
	const files = {
		mimetype: strToU8("application/epub+zip"),
		"META-INF/container.xml": strToU8(
			'<container><rootfile full-path="O/package.opf"/></container>',
		),
		"O/package.opf": strToU8(
			'<package><manifest><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/></manifest><spine><itemref idref="b"/><itemref idref="a"/></spine></package>',
		),
		"O/a.xhtml": strToU8("<html><body><p>Last</p></body></html>"),
		"O/b.xhtml": strToU8(
			"<html><head><title>skip</title></head><body><h1>Start</h1><p>First <em>thing</em><script>evil</script></p></body></html>",
		),
	};
	const data = await parse("epub", zipSync(files));
	expect(data.map((b) => b.text)).toEqual(["First thing", "Last"]);
	expect(data[0]?.chapter).toBe("Start");
	await expect(
		parse("epub", zipSync({ ...files, "../outside": strToU8("bad") })),
	).rejects.toThrow();
});
test("binary input cannot masquerade as plain text", async () => {
	await expect(parse("txt", new Uint8Array([0, 1, 2]))).rejects.toThrow();
});

test("TXT keeps ordinary sentences and understands CR and Hindi headings", async () => {
	const result = await parse(
		"txt",
		strToU8(
			"अध्याय २\r\rBook a room.\r\rPart of me stayed.\r\rChapter titles matter.",
		),
	);
	expect(result.map((b) => [b.chapter, b.text])).toEqual(
		["Book a room.", "Part of me stayed.", "Chapter titles matter."].map(
			(t) => ["अध्याय २", t],
		),
	);
});
test("unsupported bytes fail closed", async () => {
	for (const bytes of [
		strToU8("book\u0002text"),
		new Uint8Array([255, 254]),
		strToU8("  %PDF-1.4"),
	]) {
		await expect(parse("txt", bytes)).rejects.toThrow();
	}
});

function book(
	manifest: string,
	body = "<p>One.</p>",
	spine = '<itemref idref="a"/>',
) {
	return zipSync({
		mimetype: strToU8("application/epub+zip"),
		"META-INF/container.xml": strToU8(
			'<container><rootfiles><rootfile full-path="O/content.opf"/></rootfiles></container>',
		),
		"O/content.opf": strToU8(
			"<package><manifest>" +
				manifest +
				"</manifest><spine>" +
				spine +
				"</spine></package>",
		),
		"O/a.xhtml": strToU8("<html><body>" + body + "</body></html>"),
		"O/b.xhtml": strToU8("<html><body>Other.</body></html>"),
	});
}
const item = '<item id="a" href="a.xhtml" media-type="application/xhtml+xml"/>';
test("EPUB rejects ambiguous manifests, nonlocal references, and unsupported linear sections", async () => {
	for (const manifest of [
		item + '<item id="a" href="b.xhtml"/>',
		item + '<item id="b" href="./a.xhtml"/>',
		'<item id="a" href="/a.xhtml"/>',
		'<item id="a" href="%2fa.xhtml"/>',
		'<item id="a" href="a.xhtml" media-type="image/svg+xml"/>',
		"<metadata>" + item + "</metadata>",
	]) {
		await expect(parse("epub", book(manifest))).rejects.toThrow();
	}
	await expect(
		parse(
			"epub",
			book(item, "<p>one</p>", '<metadata><itemref idref="a"/></metadata>'),
		),
	).rejects.toThrow();
});
test("EPUB preserves table boundaries and rejects deeply nested markup", async () => {
	const result = await parse(
		"epub",
		book(item, "<table><tr><td>A</td><td>B</td></tr></table>"),
	);
	expect(result.map((b) => b.text).join(" ")).toBe("A B");
	await expect(
		parse("epub", book(item, "<div>".repeat(300) + "X" + "</div>".repeat(300))),
	).rejects.toThrow();
});

const scan = "q 200 0 0 200 0 0 cm BI /W 1 /H 1 /CS /G /BPC 8 ID z EI Q";
const line = (text: string) => "BT /F1 12 Tf 50 70 Td (" + text + ") Tj ET";
function pdf(...streams: string[]) {
	const ids = streams.map((_, i) => 4 + i * 2 + " 0 R");
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [" +
			ids.join(" ") +
			"] /Count " +
			ids.length +
			" >>",
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
	];
	for (const stream of streams) {
		objects.push(
			"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents " +
				(objects.length + 2) +
				" 0 R /Resources << /Font << /F1 3 0 R >> >> >>",
			"<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
		);
	}
	let data = "%PDF-1.4\n";
	let xref = "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
	for (const [i, value] of objects.entries()) {
		xref += String(data.length).padStart(10, "0") + " 00000 n \n";
		data += i + 1 + " 0 obj\n" + value + "\nendobj\n";
	}
	return strToU8(
		data +
			xref +
			"trailer\n<< /Size " +
			(objects.length + 1) +
			" /Root 1 0 R >>\nstartxref\n" +
			data.length +
			"\n%%EOF\n",
	);
}
test("digital PDF pages preserve numbers and do not send blanks to OCR", async () => {
	expect(await parse("pdf", pdf("", line("Open the door.")))).toEqual([
		{ chapter: "Page 2", page: 2, text: "Open the door." },
	]);
	await expect(parse("pdf", pdf(scan))).rejects.toThrow(
		"OCR required for pages 1",
	);
});
test("page numbers over scans still require OCR with only the relevant page", async () => {
	const pages: number[] = [];
	const result = await parse(
		"pdf",
		pdf(line("Private text."), scan + " " + line("2"), "", scan),
		async (data, page) => {
			pages.push(page);
			expect(new TextDecoder().decode(data)).not.toContain("Private text.");
			return "Uncertain   text\nCafe\u0301";
		},
	);
	expect(pages).toEqual([2, 4]);
	expect(result).toEqual([
		{ chapter: "Page 1", page: 1, text: "Private text." },
		...[2, 4].map((page) => ({
			chapter: "Page " + page,
			page,
			text: "Uncertain text Café",
			ocr: true as const,
		})),
	]);
});
test("OCR page limit is checked before making any requests", async () => {
	let count = 0;
	await expect(
		parse("pdf", pdf(...Array(51).fill(scan)), async () => {
			count++;
			return "hello";
		}),
	).rejects.toThrow();
	expect(count).toBe(0);
});
test("Document AI requests page one in each extracted payload and rejects mismatched response pages", async () => {
	const config = {
		token: "fixture",
		location: "us",
		project: "example",
		processor: "abc",
	};
	const ocr = documentAI(config, async (_url, options) => {
		expect(
			JSON.parse(String(options.body)).processOptions.individualPageSelector
				.pages,
		).toEqual([1]);
		return Response.json({
			document: { pages: [{ pageNumber: 1 }], text: "Result" },
		});
	});
	expect(await ocr(pdf(scan), 9)).toBe("Result");
	const invalid = documentAI(config, async () =>
		Response.json({ document: { pages: [{ pageNumber: 9 }], text: "Other" } }),
	);
	await expect(invalid(pdf(scan), 9)).rejects.toThrow("Unverified OCR page");
});
test("long heading-like prose stays readable and titled headings are recognized", async () => {
	const prose = "Chapter 12: " + "paper ".repeat(1000).trim();
	expect(await parse("txt", strToU8("Part IV — Water\n" + prose))).toEqual([
		{ chapter: "Part IV — Water", page: null, text: prose },
	]);
});
