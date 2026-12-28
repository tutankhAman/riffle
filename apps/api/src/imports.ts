import { fitsImportBudget, productionImports } from "./importBudget";
import { bookDetails } from "@riffle/core/imports";
import {
	canAnalyze,
	startCards,
	queueImportCards,
	runLocalCards,
} from "./privateCards";
import { cloud, storage } from "./cloud";
import { indexedPdf, readUpload, startCloud, storeChunk } from "./cloudBooks";
import { Buffer } from "node:buffer";
import { and, eq, sql, or, lt, desc, inArray } from "drizzle-orm";
import { tables, type Database } from "@riffle/db";
import { privateSpeech } from "./privateSpeech";

export type Block = {
	chapter: string;
	text: string;
	page: number | null;
	ocr?: true;
	scan?: true;
	imageOnly?: true;
};
type Extract = (format: string, data: Uint8Array) => Promise<Block[]>;
const { imports: books } = tables;
const metadata = {
	id: books.id,
	title: books.title,
	format: books.format,
	stage: books.stage,
	updated: books.updated,
	details: books.details,
	pages: sql<number>`case when stage='ready' then (select ceil(sum(length(b->>'text'))/1500.0)::int from jsonb_array_elements(blocks) b) end`,
	total: sql<number>`jsonb_array_length(blocks)`,
	cardInfo: sql<unknown>`case when cards is not null then (cards-'ideas') || jsonb_build_object('count',jsonb_array_length(cards->'ideas'),'status',case when generation is not null and updated<now()-interval '4 minutes' and (lease is null or lease<now()) then 'failed' else cards->>'status' end) end`,
};
const owned = (user: string, id: string) =>
	and(eq(books.userId, user), eq(books.id, id));
const limit = 16 * 1024 * 1024;
const stale = () => new Date(Date.now() - (cloud ? 1800000 : 90000));
const invalid = (status: number) =>
	Response.json({ error: "unavailable" }, { status });

// Keep the local Docker path as bounded as the socket service. Overlapping
// requests remain on the owner’s shelf and can be retried.
let parsing = false;
async function extract(format: string, data: Uint8Array) {
	if (parsing) throw Error("Parser busy");
	parsing = true;
	try {
		return await isolated(format, data);
	} finally {
		parsing = false;
	}
}
async function isolated(format: string, data: Uint8Array) {
	const body = new Blob([new Uint8Array(data)]);
	const signal = AbortSignal.timeout(70000);
	let output: unknown;
	if (process.env.RIFFLE_IMPORTS === "socket") {
		const result = await fetch("http://parser/" + format, {
			unix: "/ipc/parser.sock",
			method: "POST",
			body,
			signal,
		});
		if (!result.ok) throw Error();
		output = await result.json();
	} else if (process.env.RIFFLE_IMPORTS === "docker") {
		const child = Bun.spawn(
			[
				"docker",
				"run",
				"--rm",
				"-i",
				"--read-only",
				"--network=none",
				"--cap-drop=ALL",
				"--security-opt=no-new-privileges",
				"--memory=768m",
				"--cpus=1",
				"--pids-limit=64",
				"--tmpfs=/tmp:size=64m,noexec,nosuid,nodev",
				"riffle:parser",
				"timeout",
				"60",
				"bun",
				"--no-install",
				"packages/ingestion/src/service.ts",
				format,
			],
			{ stdin: body, stdout: "pipe", stderr: "ignore", signal },
		);
		output = await new Response(child.stdout).json();
		if (await child.exited) throw Error();
	} else throw Error();
	if (!Array.isArray(output) || !output.length || output.length > 50000)
		throw Error();
	let length = 0;
	return output.map((b): Block => {
		if (
			typeof b?.text !== "string" ||
			!b.text.trim() ||
			typeof b.chapter !== "string" ||
			b.chapter.length > 500 ||
			b.text.length > 96000 ||
			(b.page !== null &&
				(!Number.isSafeInteger(b.page) || b.page < 1 || b.page > 1000))
		)
			throw Error();
		length += b.chapter.length + b.text.length;
		if (length > 5000000) throw Error();
		return {
			text: b.text,
			chapter: b.chapter,
			page: b.page,
			...(b.ocr ? { ocr: true as const } : {}),
		};
	});
}
type Job = {
	id: string;
	userId: string;
	format: string;
	original: string;
	updated: Date;
};
export async function processBook(
	db: Database,
	job: Job,
	parser: Extract = extract,
) {
	const active = and(
		owned(job.userId, job.id),
		eq(books.stage, "processing"),
		eq(books.updated, job.updated),
	);
	try {
		const blocks = await parser(
			job.format,
			Buffer.from(job.original, "base64"),
		);

		const generation = crypto.randomUUID();
		const queued = await db.transaction(async (tx) => {
			const [row] = await tx
				.update(books)
				.set({ stage: "ready", blocks, updated: new Date() })
				.where(active)
				.returning({ auto: books.autoCards });
			return row?.auto && queueImportCards(tx, job.id, generation, blocks);
		});
		if (queued) runLocalCards(db, job.id, generation);
	} catch {
		await db
			.update(books)
			.set({ stage: "failed", updated: new Date() })
			.where(active);
	}
}
function launch(db: Database, job: Job) {
	void processBook(db, job).catch(() => {
		/* The lease expires and retry remains available. */
	});
}

export function privateShelf(db: Database) {
	const audio = privateSpeech(db);
	async function upload(userId: string, request: Request) {
		if (
			!cloud &&
			!["socket", "docker"].includes(process.env.RIFFLE_IMPORTS ?? "")
		)
			return invalid(503);
		const format = request.headers.get("x-format") ?? "";
		const title = decodeURIComponent(
			request.headers.get("x-title") ?? "",
		).trim();
		if (
			!title ||
			title.length > 160 ||
			/[\p{Cc}]/u.test(title) ||
			!["epub", "txt", "pdf"].includes(format) ||
			request.headers.get("x-rights") !== "confirmed"
		)
			return invalid(400);
		const autoCards = request.headers.get("x-card-consent") === "sarvam";
		if (autoCards && !canAnalyze()) return invalid(503);
		const form = request.headers
			.get("content-type")
			?.startsWith("multipart/form-data")
			? await request.formData()
			: null;
		const details = form
			? bookDetails.parse(JSON.parse(String(form.get("details"))))
			: null;
		if (autoCards && !details) return invalid(400);
		const file = form?.get("file");
		const data =
			cloud && request.headers.has("x-upload-id")
				? await readUpload(userId, request)
				: file instanceof Blob
					? new Uint8Array(await file.arrayBuffer())
					: form
						? new Uint8Array()
						: await request.bytes();
		if (!data.length || data.length > limit) return invalid(413);
		const digest = new Bun.CryptoHasher("sha256").update(data).digest("hex");
		const id = crypto.randomUUID();
		const blocks =
			cloud && format === "pdf"
				? await indexedPdf(data, form?.get("pdfIndex"))
				: undefined;
		const scans = blocks?.filter((b) => b.scan).length ?? 0;
		if (
			cloud &&
			!productionImports() &&
			(scans || autoCards) &&
			!(await fitsImportBudget(db, scans, autoCards))
		)
			return invalid(402);
		const job = {
			...(blocks ? { blocks } : {}),
			id,
			userId,
			title: details?.title ?? title,
			details,
			autoCards,
			format,
			digest,
			original: cloud ? "r2:" + id : Buffer.from(data).toString("base64"),
			stage: "processing",
			updated: new Date(),
		};
		const [inserted] = await db
			.insert(books)
			.values(job)
			.onConflictDoNothing()
			.returning(metadata);
		if (!inserted) return invalid(409);
		if (cloud)
			await startCloud(
				db,
				job.id,
				data,
				request.headers.get("x-language") === "hi-IN" ? "hi-IN" : "en-IN",
			);
		else launch(db, job);
		return Response.json(inserted, { status: 202 });
	}
	return async (userId: string, request: Request) => {
		const expected = request.headers.get("x-reader");
		if (expected && expected !== userId) return invalid(403);
		const path = new URL(request.url);
		const [id, action, extra] = path.pathname
			.slice("/v1/me/imports/".length)
			.split("/");
		const method = request.method;
		if (cloud && id === "chunk" && method === "POST")
			return storeChunk(userId, request);
		if (id === "shelf" && !action) {
			if (method === "POST") return upload(userId, request);
			if (method === "GET") {
				// Background progress polling only needs the active books. Keep
				// large JPEG covers out of repeated responses.
				const ids = path.searchParams.getAll("id");
				if (ids.length > 32 || ids.some((id) => !/^[a-f0-9-]{36}$/.test(id)))
					return invalid(400);
				const rows = await db
					.select(
						ids.length
							? { ...metadata, details: sql`details - 'cover'` }
							: metadata,
					)
					.from(books)
					.where(
						and(
							eq(books.userId, userId),
							ids.length ? inArray(books.id, ids) : undefined,
						),
					)
					.orderBy(desc(books.updated));
				return Response.json({
					cloud,
					canAnalyze: canAnalyze(),
					enabled:
						cloud ||
						["socket", "docker"].includes(process.env.RIFFLE_IMPORTS ?? ""),
					items: rows.map((r) =>
						r.stage === "processing" && r.updated < stale()
							? { ...r, stage: "failed" }
							: r,
					),
				});
			}
		}
		if (!id || extra !== undefined || !/^[a-f0-9-]{36}$/.test(id))
			return invalid(404);
		const match = owned(userId, id);
		if (method === "GET" && action === "original") {
			const [row] = await db
				.select({ original: books.original })
				.from(books)
				.where(and(match, eq(books.stage, "ready"), eq(books.format, "pdf")));
			if (!row) return invalid(404);
			const bytes =
				row.original === "r2:" + id
					? cloud && (await storage.get("private/" + id + "/original"))
					: Buffer.from(row.original, "base64");
			if (!bytes || !bytes.length || bytes.length > limit) return invalid(404);
			return new Response(new Blob([new Uint8Array(bytes)]).stream(), {
				headers: {
					"Content-Type": "application/octet-stream",
					"Content-Disposition": "attachment",
					"Cache-Control": "private, no-store",
					"X-Content-Type-Options": "nosniff",
				},
			});
		}
		if (method === "DELETE" && !action) {
			await db.delete(books).where(match);
			return new Response(null, { status: 204 });
		}
		if (method === "POST" && action === "retry") {
			const [job] = await db
				.update(books)
				.set({ stage: "processing", updated: new Date() })
				.where(
					and(
						match,
						or(
							eq(books.stage, "failed"),
							and(eq(books.stage, "processing"), lt(books.updated, stale())),
						),
					),
				)
				.returning();
			if (!job) return invalid(409);
			if (cloud) await startCloud(db, job.id);
			else launch(db, job);
			return Response.json({ id }, { status: 202 });
		}
		if (method === "POST" && action === "audio")
			return audio(userId, id, path.searchParams, request);
		if (method === "GET" && action === "ideas") {
			const [row] = await db
				.select({ cards: books.cards })
				.from(books)
				.where(and(match, eq(books.stage, "ready")));
			return row ? Response.json(row.cards?.ideas ?? []) : invalid(404);
		}
		const [item] = await db
			.select({ ...metadata, blocks: books.blocks, cards: books.cards })
			.from(books)
			.where(match);
		if (!item || item.stage !== "ready" || !Array.isArray(item.blocks))
			return invalid(404);
		const blocks = item.blocks as Block[];
		if (method === "POST" && action === "details") {
			const details = bookDetails.parse(await request.json());
			if (request.headers.get("x-card-consent") === "sarvam") {
				if (!canAnalyze()) return invalid(503);
				return (await startCards(
					db,
					userId,
					id,
					details,
					item.cards,
					blocks,
					path.searchParams.get("more"),
				))
					? Response.json({ id }, { status: 202 })
					: invalid(409);
			}
			const saved = await db
				.update(books)
				.set({ details, title: details.title })
				.where(and(match, sql`generation is null`))
				.returning({ id: books.id });
			return saved.length ? Response.json({ id }) : invalid(409);
		}
		if (method === "GET" && !action)
			return Response.json({
				...item,
				blocks,
				canGenerate:
					cloud ||
					(!!process.env.SARVAM_API_KEY &&
						!process.env.CI &&
						process.env.RIFFLE_AUDIO_MODE === "release" &&
						Number(process.env.RIFFLE_BULBUL_LIMIT_INR) > 0),
			});
		return invalid(404);
	};
}
