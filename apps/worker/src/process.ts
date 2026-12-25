import { z } from "zod";
import { eq } from "drizzle-orm";
import { parse } from "@riffle/ingestion";
import { digest, validateEdition, type Edition } from "@riffle/core/edition";
import { tables, type Database } from "@riffle/db";
import { enqueue } from "@riffle/db/jobs";
import { analyze, promptVersion } from "@riffle/ai/analysis";
import { Ledger } from "@riffle/ai/budget";
import { flux } from "@riffle/ai/speech";
import type { Store } from "@riffle/infrastructure";
import { Blocked, type Job } from "./loop";
import { runClip } from "@riffle/media/jobs";

const slug = z
	.string()
	.max(50)
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const text = z.string().trim().min(1).max(512);
const meta = z
	.strictObject({
		bookId: slug,
		version: z.int().positive(),
		title: text,
		author: text,
		provenance: text,
		genre: z.enum([
			"psychology",
			"philosophy",
			"self-improvement",
			"business",
			"fiction",
			"mystery",
			"romance",
			"science",
		]),
		depth: z.enum(["excerpt", "complete"]),
		rights: z.strictObject({
			excerpt: z.literal(true),
			full: z.boolean(),
			translate: z.literal(true),
			distribute: z.literal(true),
			narrate: z.boolean(),
		}),
		analysisAllowed: z.literal(true),
	})
	.refine((m) => m.depth === "excerpt" || m.rights.full);
const upload = z.strictObject({
	meta,
	format: z.enum(["txt", "pdf", "epub"]),
	hash: z.string().regex(/^[a-f0-9]{64}$/),
});
const proposal = z.strictObject({
	source: z.string().regex(/^[a-f0-9]{64}$/),
	block: z.int().nonnegative(),
	version: z.literal(promptVersion),
});
export type Services = { db: Database; privateStore: Store; mediaStore: Store };
export function hashBytes(bytes: Uint8Array) {
	return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}
async function read(store: Store, key: string) {
	const bytes = await store.get(key);
	if (!bytes) throw Error("Missing artifact");
	return bytes;
}
export async function getJob(db: Database, id: string) {
	const [job] = await db
		.select()
		.from(tables.jobs)
		.where(eq(tables.jobs.id, id));
	if (!job) throw new Blocked("invalid_input");
	return job;
}
async function result(services: Services, id: string, kind: Job["kind"]) {
	const job = await getJob(services.db, id);
	if (job.status !== "ready" || job.kind !== kind || !job.output)
		throw new Blocked("review_required");
	const bytes = await read(services.privateStore, job.output);
	if (job.output !== "results/" + hashBytes(bytes) + ".json")
		throw new Blocked("invalid_input");
	return JSON.parse(new TextDecoder().decode(bytes));
}
export async function submit(
	s: Services,
	format: string,
	bytes: Uint8Array,
	metadata: unknown,
) {
	if (!bytes.length || bytes.length > 16 * 1024 * 1024)
		throw new Blocked("invalid_input");
	const data = upload.parse({ meta: metadata, format, hash: hashBytes(bytes) });
	const id = digest(data);
	await s.privateStore.put(
		"inputs/" + data.hash,
		bytes,
		"application/octet-stream",
	);
	await enqueue(s.db, {
		id,
		editionId: data.meta.bookId + "-v" + data.meta.version,
		kind: "parse",
		input: JSON.stringify(data),
	});
	return id;
}
export async function propose(s: Services, source: string, block: number) {
	const doc = await result(s, source, "parse");
	const data = proposal.parse({ source, block, version: promptVersion });
	if (!doc.blocks[block]) throw new Blocked("invalid_input");
	const id = digest(data);
	await enqueue(s.db, {
		id,
		editionId: doc.id,
		kind: "analyze",
		input: JSON.stringify(data),
	});
	return id;
}
async function extract(s: Services, job: Job) {
	const data = upload.parse(JSON.parse(job.input));
	const bytes = await read(s.privateStore, "inputs/" + data.hash);
	if (
		job.editionId !== data.meta.bookId + "-v" + data.meta.version ||
		hashBytes(bytes) !== data.hash ||
		digest(data) !== job.id
	)
		throw new Blocked("invalid_input");
	const { analysisAllowed: _, ...metadata } = data.meta;
	try {
		const parsed = await parse(data.format, bytes);
		const blocks = parsed.map(({ chapter, page, text }, i) => ({
			chapter,
			page,
			text,
			id: job.editionId + "-s" + (i + 1),
		}));
		return {
			...metadata,
			id: job.editionId,
			schema: 1,
			blocks,
			sourceHash: digest(blocks),
		};
	} catch (e) {
		throw new Blocked(
			e instanceof Error && e.message.includes("OCR")
				? "ocr_required"
				: "invalid_input",
		);
	}
}
async function generate(s: Services, job: Job, fixture?: typeof analyze) {
	const data = proposal.parse(JSON.parse(job.input));
	const doc = await result(s, data.source, "parse");
	if (doc.id !== job.editionId || digest(data) !== job.id)
		throw new Blocked("invalid_input");
	const active = await getJob(s.db, job.id);
	if (
		active.lease !== job.lease ||
		active.status !== "running" ||
		active.available.getTime() <= Date.now()
	)
		throw new Blocked("withdrawn");
	const key = fixture ? "fixture" : process.env.SARVAM_API_KEY;
	if (!key || (!fixture && process.env.CI))
		throw new Blocked("provider_disabled");
	const ledger = fixture
		? new Ledger(":memory:", 5)
		: new Ledger(
				".riffle/105b.sqlite",
				Number(process.env.RIFFLE_105B_LIMIT_INR),
			);
	try {
		const { ideas, usage } = await (fixture ?? analyze)({
			key,
			ledger,
			bookId: doc.id,
			title: doc.title,
			blocks: [doc.blocks[data.block].text],
			count: 1,
			maxTokens: 1200,
		});
		return {
			source: data.source,
			version: data.version,
			model: "sarvam-105b",
			usage,
			idea: {
				...ideas[0],
				block: data.block,
				id: doc.id + "-" + (data.block + 1),
			},
		};
	} finally {
		ledger.close();
	}
}
export async function run(s: Services, job: Job, fixture?: typeof analyze) {
	if (job.kind === "flux") {
		const key = process.env.DEEPGRAM_API_KEY;
		if (
			!key ||
			process.env.RIFFLE_DEEPGRAM_ENABLED !== "true" ||
			process.env.CI ||
			process.env.NODE_ENV === "production"
		)
			throw new Blocked("provider_disabled");
		return runClip(s.db, job, s.mediaStore, (clip) => flux(clip, key));
	}
	const data =
		job.kind === "parse"
			? await extract(s, job)
			: await generate(s, job, fixture);
	const bytes = new TextEncoder().encode(JSON.stringify(data));
	const key = "results/" + hashBytes(bytes) + ".json";
	await s.privateStore.put(key, bytes, "application/json");
	return key;
}
export async function review(s: Services, source: string, ids: string[]) {
	const doc = await result(s, source, "parse");
	if (
		!Array.isArray(ids) ||
		ids.length < 1 ||
		ids.length > 100 ||
		new Set(ids).size !== ids.length
	)
		throw new Blocked("invalid_input");
	const proposals = [];
	for (const id of ids) {
		const entry = await result(s, id, "analyze");
		if (entry.source !== source) throw new Blocked("invalid_input");
		proposals.push(entry);
	}
	return {
		edition: { ...doc, ideas: proposals.map((p) => ({ ...p.idea })) },
		trace: { source, ids, proposals },
	};
}
export async function approve(
	s: Services,
	draft: {
		edition: Omit<Edition, "review">;
		trace: { source: string; ids: string[] };
	},
	reviewer: string,
) {
	const { edition, trace } = draft;
	const original = await review(s, trace.source, trace.ids);
	const { ideas, ...body } = edition;
	const { ideas: raw, ...stored } = original.edition;
	if (
		digest(body) !== digest(stored) ||
		digest(trace) !== digest(original.trace) ||
		ideas.length !== raw.length ||
		ideas.some((i, k) => i.id !== raw[k].id || i.block !== raw[k].block)
	)
		throw new Blocked("invalid_input");
	const accepted = validateEdition({
		...edition,
		review: { by: reviewer, hash: digest(edition) },
	});
	await s.privateStore.put(
		"reviews/" + accepted.review.hash + ".json",
		new TextEncoder().encode(JSON.stringify({ accepted, trace })),
		"application/json",
	);
	return accepted;
}
