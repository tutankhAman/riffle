import { Book, maxInput, maxPages, maxScans, maxScanBytes } from "./limits";
export type { Block } from "./limits";
export type Format = "txt" | "epub" | "pdf";
type OCR = (pdf: Uint8Array, page: number) => Promise<string>;

async function readJSON(
	stream: ReadableStream<Uint8Array> | null,
	limit: number,
): Promise<unknown> {
	if (!stream) throw Error("Empty parser response");
	const decoder = new TextDecoder("utf8", { fatal: true });
	let output = "";
	for await (const chunk of stream) {
		limit -= chunk.byteLength;
		if (limit < 0) throw Error("Oversized response");
		output += decoder.decode(chunk, { stream: true });
	}
	return JSON.parse(output + decoder.decode());
}

function record(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function pageNumber(value: unknown): value is number {
	return (
		typeof value === "number" &&
		Number.isInteger(value) &&
		value >= 1 &&
		value <= maxPages
	);
}
function validate(result: unknown, format: Format, extract: boolean) {
	if (
		!record(result) ||
		!Array.isArray(result.blocks) ||
		!Array.isArray(result.scans) ||
		result.scans.length > maxScans
	)
		throw Error("Invalid parser output");
	const pages = new Set<number>();
	const book = new Book();
	for (const block of result.blocks) {
		if (
			!record(block) ||
			typeof block.chapter !== "string" ||
			typeof block.text !== "string"
		)
			throw Error("Invalid block");
		const page = block.page;
		if (format === "pdf") {
			if (
				!pageNumber(page) ||
				pages.has(page) ||
				block.chapter !== "Page " + page
			)
				throw Error("Invalid page");
			pages.add(page);
			book.add(block.chapter, block.text, page);
		} else {
			if (page !== null) throw Error("Unexpected page");
			book.add(block.chapter, block.text);
		}
	}
	let bytes = 0;
	const scans = result.scans.map((scan: unknown) => {
		if (
			format !== "pdf" ||
			!record(scan) ||
			!pageNumber(scan.page) ||
			pages.has(scan.page)
		)
			throw Error("Invalid scan");
		pages.add(scan.page);
		if (!extract) return { page: scan.page, data: new Uint8Array() };
		if (
			typeof scan.pdf !== "string" ||
			scan.pdf.length > Math.ceil(maxInput / 3) * 4
		)
			throw Error("Invalid OCR payload");
		const data = Buffer.from(scan.pdf, "base64");
		bytes += data.length;
		if (
			bytes > maxScanBytes ||
			data.length > maxInput ||
			data.subarray(0, 5).toString() !== "%PDF-"
		)
			throw Error("Invalid OCR payload");
		return { page: scan.page, data };
	});
	if (!book.blocks.length && !scans.length) throw Error("Empty document");
	return { book, scans };
}

export async function parse(format: Format, data: Uint8Array, ocr?: OCR) {
	if (!data.length || data.length > maxInput)
		throw new Error("Invalid upload size");
	if (!["txt", "epub", "pdf"].includes(format))
		throw Error("Unsupported format");
	const child = Bun.spawn(
		[
			process.execPath,
			"--no-env-file",
			import.meta.dir + "/child.ts",
			format,
			ocr ? "ocr" : "local",
		],
		{
			cwd: import.meta.dir,
			env: { BUN_JSC_useJIT: "false" },
			stdin: new Blob([new Uint8Array(data)]),
			stdout: "pipe",
			stderr: "ignore",
			timeout: 25000,
			killSignal: "SIGKILL",
		},
	);
	let output: unknown;
	try {
		output = await readJSON(child.stdout, 56 * 1024 * 1024);
		if ((await child.exited) !== 0) throw Error();
	} catch {
		if (child.exitCode === null) child.kill("SIGKILL");
		throw Error("Invalid or oversized document");
	}
	const { book, scans } = validate(output, format, !!ocr);
	if (!scans.length) return book.blocks;
	if (!ocr)
		throw new Error(
			"OCR required for pages " + scans.map((s) => s.page).join(", "),
		);
	for (const { page, data } of scans) {
		const text = await ocr(data, page);
		book.add("Page " + page, text, page, true);
	}
	return book.blocks.sort((a, b) => (a.page ?? 0) - (b.page ?? 0));
}

export function documentAI(
	config: {
		token: string;
		location: string;
		project: string;
		processor: string;
	},
	send: (url: string, init: RequestInit) => Promise<Response> = fetch,
): OCR {
	const { token, location, project, processor } = config;
	if (
		!token ||
		![location, project, processor].every((s) => /^[a-z0-9-]+$/.test(s))
	)
		throw Error("Missing Document AI settings");
	return async (pdf) => {
		const url =
			"https://" +
			location +
			"-documentai.googleapis.com/v1/projects/" +
			project +
			"/locations/" +
			location +
			"/processors/" +
			processor +
			":process";
		const result = await send(url, {
			method: "POST",
			redirect: "error",
			signal: AbortSignal.timeout(60000),
			headers: {
				Authorization: "Bearer " + token,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				rawDocument: {
					mimeType: "application/pdf",
					content: Buffer.from(pdf).toString("base64"),
				},
				processOptions: { individualPageSelector: { pages: [1] } },
				fieldMask: "text,pages.pageNumber",
			}),
		});
		if (!result.ok) throw Error("OCR HTTP " + result.status);
		const response = await readJSON(result.body, 1024 * 1024);
		const doc = record(response) ? response.document : null;
		if (
			!record(doc) ||
			!Array.isArray(doc.pages) ||
			doc.pages.length !== 1 ||
			doc.pages[0]?.pageNumber !== 1 ||
			typeof doc.text !== "string"
		)
			throw Error("Unverified OCR page");
		return doc.text;
	};
}
