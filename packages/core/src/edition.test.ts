import { expect, test } from "bun:test";
import { digest, type Edition, validateEdition } from "./edition";

const block: Edition["blocks"][number] = {
	id: "gate",
	chapter: "Opening",
	page: null,
	text: "A crow opened the gate.",
};
const idea = {
	id: "first-flight",
	block: 0,
	quote: "opened the gate",
	hook: "Who opened the gate?",
	hookHi: "फाटक किसने खोला?",
	reveal: "A crow found a way in.",
	topic: "Crows",
	prompt: "What did the crow open?",
	answer: "The gate.",
};
const rights = {
	excerpt: true,
	full: false,
	translate: true,
	distribute: true,
	narrate: false,
};
function reviewed(changes: Record<string, unknown> = {}) {
	const body = {
		schema: 1,
		id: "the-crow-v2",
		bookId: "the-crow",
		version: 2,
		title: "The Crow",
		author: "Riffle",
		genre: "fiction",
		depth: "excerpt",
		provenance: "Original test story",
		rights,
		blocks: [block],
		ideas: [idea],
		...changes,
	};
	const content = { ...body, sourceHash: digest(body.blocks) };
	return { ...content, review: { by: "Editor", hash: digest(content) } };
}

test("digest sorts nested keys, preserves arrays and hashes UTF-8 JSON", () => {
	const hash = digest({ z: true, a: [{ z: 1, b: "समय" }, 2] });
	expect(hash).toBe(
		"2c3f4be0326bdc7fffc9cac29e46fee0ac31cfd572627cdd8c15208f0f31e7d5",
	);
	expect(digest({ a: [2, { b: "समय", z: 1 }], z: true })).not.toBe(hash);
});

test("reviewed excerpts and complete books can publish without narration", () => {
	for (const edition of [
		reviewed(),
		reviewed({ depth: "complete", rights: { ...rights, full: true } }),
	]) {
		expect(edition).toEqual(validateEdition(edition));
	}
});

test("bilingual publication requires every relevant permission", () => {
	for (const key of ["excerpt", "translate", "distribute"]) {
		expect(() =>
			validateEdition(reviewed({ rights: { ...rights, [key]: false } })),
		).toThrow();
	}
	expect(() => validateEdition(reviewed({ depth: "complete" }))).toThrow();
});

test("source changes and unreviewed revisions invalidate approval independently", () => {
	const edition = reviewed();
	const changed = reviewed({
		blocks: [{ ...block, text: "The crow opened the gate." }],
	});
	const { review, ...body } = { ...changed, sourceHash: edition.sourceHash };
	expect(() =>
		validateEdition({ ...body, review: { ...review, hash: digest(body) } }),
	).toThrow(/source/i);
	expect(() => validateEdition({ ...edition, title: "Revised" })).toThrow(
		/review/i,
	);
});

test("only a unique verbatim match in the selected block is valid", () => {
	for (const patch of [
		{ ideas: [{ ...idea, block: 1 }] },
		{ ideas: [{ ...idea, quote: "Opened the gate" }] },
		{ blocks: [{ ...block, text: "aaa" }], ideas: [{ ...idea, quote: "aa" }] },
		{
			blocks: [block, { ...block, id: "after", text: "A closed gate." }],
			ideas: [{ ...idea, block: 1 }],
		},
	])
		expect(() => validateEdition(reviewed(patch))).toThrow();
});

test("reject invalid anchors, duplicate IDs, unknown fields and empty or mislabeled content", () => {
	for (const patch of [
		{ schema: 2 },
		{ id: "the-crow-v1" },
		{ genre: "fable" },
		{ bookId: "../crow", id: "../crow-v2" },
		{ ideas: [] },
		{ blocks: [] },
		{ blocks: [block, block] },
		{ ideas: [idea, idea] },
		{ blocks: [{ ...block, id: "bad--slug" }] },
		{ ideas: [{ ...idea, id: "Bad ID" }] },
		{ provenance: "  " },
		{ unexpected: true },
		{ rights: { ...rights, full: null } },
		...["English", "१२३।", "ि"].map((hookHi) => ({
			ideas: [{ ...idea, hookHi }],
		})),
	])
		expect(() => validateEdition(reviewed(patch))).toThrow();
});
