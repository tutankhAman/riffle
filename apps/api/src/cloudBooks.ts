import { consumeCards, queueImportCards } from "./privateCards";
import { type Database, tables } from "@riffle/db";
import { eq, sql, and } from "drizzle-orm";
import { Buffer } from "node:buffer";
import { PDFDocument } from "pdf-lib";
import { epub } from "../../../packages/ingestion/src/epub";
import {
	Book,
	maxInput,
	normalize,
} from "../../../packages/ingestion/src/limits";
import { storage, dispatch, usage } from "./cloud";

const uuid = /^[a-f0-9-]{36}$/;
const chunk = 3 * 1024 * 1024;
const { imports: books } = tables;
const digest = (bytes: Uint8Array | string) =>
	new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
const incoming = (id: string, user: string, n: number) =>
	"incoming/" + id + "/" + digest(user) + "/" + n;
export async function storeChunk(user: string, request: Request) {
	const q = new URL(request.url).searchParams,
		id = q.get("id") ?? "",
		n = Number(q.get("n"));
	if (!uuid.test(id) || !Number.isInteger(n) || n < 0 || n > 5)
		return new Response(null, { status: 400 });
	const bytes = await request.bytes();
	if (!bytes.length || bytes.length > chunk)
		return new Response(null, { status: 413 });
	await dispatch("expire", id);
	await storage.put(incoming(id, user, n), bytes, "application/octet-stream");
	return new Response(null, { status: 204 });
}
export async function readUpload(user: string, request: Request) {
	const id = request.headers.get("x-upload-id");
	if (!id) return request.bytes();
	const size = Number(request.headers.get("x-upload-size"));
	if (
		!uuid.test(id) ||
		!Number.isInteger(size) ||
		size <= chunk ||
		size > maxInput
	)
		throw Error("Invalid upload");
	const bytes = new Uint8Array(size);
	for (let i = 0; i * chunk < size; i++) {
		const part = await storage.get(incoming(id, user, i));
		if (part?.length !== Math.min(chunk, size - i * chunk))
			throw Error("Incomplete upload");
		bytes.set(part, i * chunk);
	}
	return bytes;
}
export async function startCloud(
	db: Database,
	id: string,
	data?: Uint8Array,
	language = "en-IN",
) {
	const generation = crypto.randomUUID();
	try {
		if (data)
			await storage.put(
				"private/" + id + "/original",
				data,
				"application/octet-stream",
			);
		await db.execute(
			sql`insert into import_jobs(book,generation,language) values(${id},${generation},${language}) on conflict(book) do update set generation=excluded.generation, leased_until=null`,
		);
		await dispatch("process", id, generation);
	} catch {
		await db.update(books).set({ stage: "failed" }).where(eq(books.id, id));
		if (
			data &&
			!(await db.select({ id: books.id }).from(books).where(eq(books.id, id)))
				.length
		)
			await dispatch("purge", id);
		throw Error("Import unavailable");
	}
}
export function readLocal(format: string, bytes: Uint8Array) {
	const book = new Book();
	if (format === "epub") epub(bytes, book.add.bind(book));
	else if (format === "txt") {
		const text = new TextDecoder("utf8", { fatal: true }).decode(bytes);
		if (text.trimStart().startsWith("%PDF-")) throw Error("Wrong format");
		let chapter = "Opening";
		for (const part of text.split(/(?:\r?\n\s*){2,}/)) {
			const lines = part.trim().split(/\r?\n/);
			if (
				/^(chapter|book|part|अध्याय|भाग)\s+/iu.test(lines[0] ?? "") &&
				lines[0]!.length < 200
			)
				chapter = normalize(lines.shift()!);
			book.add(chapter, lines.join(" "));
		}
	}
	if (
		!book.blocks.length ||
		Buffer.byteLength(JSON.stringify(book.blocks)) > 4000000
	)
		throw Error("Empty or oversized book");
	return book.blocks;
}
type Page = {
	page_num: number;
	blocks: { text: string; reading_order: number }[];
};
type Result = {
	status: string;
	job_id: string;
	documents?: { pages: Page[]; partial: boolean }[];
};
async function documentAI(path: string, body?: FormData): Promise<Result> {
	const r = await fetch("https://api.sarvam.ai/doc-ai/v1/job/" + path, {
		headers: { "api-subscription-key": process.env.SARVAM_API_KEY! },
		redirect: "error",
		signal: AbortSignal.timeout(55000),
		...(body ? { method: "POST", body } : {}),
	});
	if (!r.ok) throw Error("Document service " + r.status);
	return r.json() as Promise<Result>;
}
export async function parseBatch(
	bytes: Uint8Array,
	start: number,
	language: string,
) {
	const pdf = await PDFDocument.load(bytes, {
		ignoreEncryption: false,
		updateMetadata: false,
	});
	const length = pdf.getPageCount();
	if (length < 1 || length > 1000 || start >= length)
		throw Error("Invalid page count");
	const count = Math.min(20, length - start);
	if (length > 20) {
		const part = await PDFDocument.create();
		for (const page of await part.copyPages(
			pdf,
			Array.from({ length: count }, (_, i) => start + i),
		))
			part.addPage(page);
		bytes = await part.save();
	}
	const form = new FormData();
	form.set(
		"file",
		new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
		"document.pdf",
	);
	form.set("output_format", "json");
	form.set("language", language);
	form.set("digital_text", "true");
	return { count, length, form };
}
export async function consume(
	db: Database,
	{ id, generation }: { id: string; generation: string },
) {
	const done = () => new Response(null, { status: 204 }),
		again = () => new Response(null, { status: 202 });
	if (!uuid.test(id) || !uuid.test(generation)) return done();
	const [job] = await db.execute(
		sql`update import_jobs j set leased_until=now()+interval '100 seconds' from private_books b where j.book=b.id and b.id=${id} and j.generation=${generation} and b.stage='processing' and (j.leased_until is null or j.leased_until<now()) returning b.auto_cards,b.format,b.digest,b.updated,j.provider_id,j.language,j.cursor_page`,
	);
	if (!job) {
		if (await consumeCards(db, id, generation)) return again();
		const waiting = await db.execute(
			sql`select 1 from import_jobs j join private_books b on b.id=j.book where j.book=${id} and j.generation=${generation} and b.stage='processing'`,
		);
		return waiting.length ? again() : done();
	}
	const current = and(
		eq(books.id, id),
		eq(books.stage, "processing"),
		sql`exists(select 1 from import_jobs where book=${id} and generation=${generation})`,
	);
	const start = Number(job.cursor_page);
	try {
		if (Date.now() - new Date(String(job.updated)).getTime() > 1800000)
			throw Error("Processing timeout");
		if (!job.provider_id) {
			const bytes = await storage.get("private/" + id + "/original");
			if (!bytes || digest(bytes) !== job.digest) throw Error("Missing book");
			if (job.format !== "pdf") {
				const blocks = readLocal(String(job.format), bytes);
				const queued = await db.transaction(async (tx) => {
					const [row] = await tx
						.update(books)
						.set({ blocks, stage: "ready", updated: new Date() })
						.where(current)
						.returning({ id: books.id });
					return (
						row &&
						job.auto_cards &&
						(await queueImportCards(tx, id, generation, blocks))
					);
				});
				return queued ? again() : done();
			}
			const { form, count, length } = await parseBatch(
				bytes,
				start,
				String(job.language),
			);
			const result = await documentAI("parse", form);
			if (!result.job_id) throw Error("Missing identifier");
			const marker = JSON.stringify({ job: result.job_id, count, length });
			await db.execute(
				sql`update import_jobs set provider_id=${marker},leased_until=null where book=${id} and generation=${generation}`,
			);
			await usage(db, "document", count);
			return again();
		}
		const marker = JSON.parse(String(job.provider_id));
		const key = encodeURIComponent(marker.job);
		const status = (await documentAI(key + "/status")).status;
		if (["failed", "rejected", "partially_completed"].includes(status)) {
			await db.execute(
				sql`update import_jobs set provider_id=null where book=${id} and generation=${generation}`,
			);
			throw Error("Incomplete OCR");
		}
		if (status !== "completed") {
			await db.execute(
				sql`update import_jobs set leased_until=null where book=${id} and generation=${generation}`,
			);
			return again();
		}
		const doc = (await documentAI(key + "/results")).documents?.[0];
		if (!doc || doc.partial || doc.pages.length !== marker.count)
			throw Error("Incomplete pages");
		const book = new Book();
		for (const page of doc.pages.sort((a, b) => a.page_num - b.page_num)) {
			const n = start + page.page_num;
			const text = page.blocks
				.sort((a, b) => a.reading_order - b.reading_order)
				.map((b) => b.text)
				.join("\n");
			if (text.trim()) book.add("Page " + n, text, n, true);
		}
		const next = start + marker.count,
			finished = next >= marker.length;
		const queued = await db.transaction(async (tx) => {
			const [row] = await tx
				.update(books)
				.set({
					blocks: sql`coalesce(blocks,'[]'::jsonb) || ${JSON.stringify(book.blocks)}::text::jsonb`,
					stage: finished ? "ready" : "processing",
					updated: new Date(),
				})
				.where(current)
				.returning({
					n: sql<number>`jsonb_array_length(blocks)`,
					...(finished && job.auto_cards ? { blocks: books.blocks } : {}),
					size: sql<number>`octet_length(blocks::text)`,
				});
			if (!row) return;
			if ((finished && !row.n) || row.size > 4000000)
				throw Error("Invalid OCR output");
			await tx.execute(
				sql`update import_jobs set provider_id=null,cursor_page=${next},leased_until=null where book=${id} and generation=${generation}`,
			);
			if (finished && row.blocks)
				return queueImportCards(
					tx,
					id,
					generation,
					row.blocks as import("./imports").Block[],
				);
		});
		return finished && !queued ? done() : again();
	} catch (error) {
		console.error(
			"Import failed",
			error instanceof Error && /^Document service \d+$/.test(error.message)
				? error.message
				: "extraction",
		);
		await db
			.update(books)
			.set({ stage: "failed", updated: new Date() })
			.where(current);
		return done();
	}
}
