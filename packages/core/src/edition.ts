import { z } from "zod";

// Canonicalize object keys at every level while retaining source and idea order.
function canonical(value: unknown): string {
	if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
	if (value && typeof value === "object") {
		const fields = Object.entries(value)
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(([key, item]) => JSON.stringify(key) + ":" + canonical(item));
		return "{" + fields.join(",") + "}";
	}
	if (
		value === null ||
		typeof value === "string" ||
		typeof value === "boolean" ||
		Number.isFinite(value)
	)
		return JSON.stringify(value);
	throw new TypeError("Expected a JSON value");
}

export function digest(value: unknown): string {
	return new Bun.CryptoHasher("sha256").update(canonical(value)).digest("hex");
}

const id = z
	.string()
	.max(80)
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const text = z.string().regex(/\S/);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const block = z.strictObject({
	id,
	chapter: text,
	page: z.int().positive().nullable(),
	text,
});
const idea = z.strictObject({
	id,
	block: z.int().nonnegative(),
	quote: text,
	hook: text.regex(/[A-Za-z]/),
	hookHi: text.regex(/(?=\p{Script=Devanagari})\p{Letter}/u),
	reveal: text,
	topic: text,
	prompt: text,
	answer: text,
});
const edition = z.strictObject({
	schema: z.literal(1),
	id,
	bookId: id,
	version: z.int().positive(),
	title: text,
	author: text,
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
	depth: z.enum(["complete", "excerpt"]),
	provenance: text,
	rights: z.strictObject({
		excerpt: z.boolean(),
		full: z.boolean(),
		translate: z.boolean(),
		narrate: z.boolean(),
		distribute: z.boolean(),
	}),
	sourceHash: hash,
	blocks: z.array(block).min(1),
	ideas: z.array(idea).min(1),
	review: z.strictObject({ by: text, hash }),
});
export type Edition = z.infer<typeof edition>;

function uniqueIds(records: { id: string }[], kind: string) {
	const seen = new Set<string>();
	for (const { id } of records) {
		if (seen.has(id)) throw new Error(`Duplicate ${kind} ID: ${id}`);
		seen.add(id);
	}
}

export function validateEdition(input: unknown): Edition {
	const parsed = edition.parse(input);
	const { review, ...body } = parsed;
	if (body.id !== `${body.bookId}-v${body.version}`)
		throw new Error("Edition ID must match the book and version");

	const { rights } = body;
	if (
		!rights.excerpt ||
		!rights.translate ||
		!rights.distribute ||
		(body.depth === "complete" && !rights.full)
	)
		throw new Error("Missing rights for bilingual publication at this depth");

	uniqueIds(body.blocks, "block");
	uniqueIds(body.ideas, "idea");
	for (const { id, block, quote } of body.ideas) {
		const source = body.blocks[block];
		if (!source) throw new Error(`Unknown source block for idea ${id}`);
		const start = source.text.indexOf(quote);
		// Search from the next character to detect overlapping matches as well.
		if (start < 0 || source.text.indexOf(quote, start + 1) !== -1)
			throw new Error(`Expected one exact source quotation for idea ${id}`);
	}
	if (digest(body.blocks) !== body.sourceHash)
		throw new Error("Source hash does not match the blocks");
	if (digest(body) !== review.hash)
		throw new Error("Review hash does not match the edition");
	return parsed;
}
