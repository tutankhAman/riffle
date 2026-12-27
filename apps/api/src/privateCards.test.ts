import { test, expect } from "bun:test";
import { cardCount, bookDetails } from "@riffle/core/imports";
import { batch, passages, plan } from "./privateCards";
import { analyze } from "@riffle/ai/analysis";
const details = bookDetails.parse({
	title: "Quiet Garden",
	author: "",
	cover: "",
	color: "#553311",
	genre: "general",
	language: "en",
	isbn: "",
});
const blocks = Array.from({ length: 100 }, (_, n) => ({
	chapter: "Ch " + n,
	page: null,
	text: "A small bird stopped at the gate of garden " + n + ".",
}));
test("length tiers and interleaved passage selection preserve chapter ordinals", () => {
	expect(
		[1, 49, 50, 100, 101, 200, 201, 400, 401, 600, 601].map(cardCount),
	).toEqual([5, 5, 10, 10, 15, 15, 25, 25, 35, 35, 45]);
	expect(plan(blocks).target).toBe(5);
	expect(passages(blocks, 10, 0, false).map((p) => p.block)).toEqual([
		0, 20, 40, 60, 80,
	]);
	expect(passages(blocks, 10, 5, false).map((p) => p.block)).toEqual([
		10, 30, 50, 70, 90,
	]);
	expect(passages(blocks, 10, 5, true).every((s) => s.block < 80)).toBe(true);
});
test("only Sarvam 105B receives selected passages and every quote maps to the original text", async () => {
	const run = (bad: boolean) =>
		batch(
			"id",
			details,
			blocks,
			{ status: "working", ideas: [], synopsis: "", target: 5, cost: 0 },
			(options) =>
				analyze({
					...options,
					key: "fixture",
					fetch: async (url, init) => {
						expect(url).toBe("https://api.sarvam.ai/v2/chat/completions");
						const body = JSON.parse(String(init.body));
						expect(body.model).toBe("sarvam-105b");
						expect(body.messages[1].content).not.toContain("garden 99.");
						const ideas = options.blocks.map((quote, block) => ({
							block,
							quote: bad ? "Unrelated sentence" : quote,
							hook: "Which garden " + block + "?",
							setup: "The orchard fell silent beside the garden gate.",
							setupHi: "बगीचे के फाटक के पास सन्नाटा छा गया।",
							hookHi: "बगीचे के दरवाज़े पर कौन रुका?",
							topic: "Nature",
							prompt: "Who stopped?",
							answer: "A small bird",
							reveal: "A small bird stopped at the gate.",
						}));
						return Response.json({
							usage: { prompt_tokens: 440, completion_tokens: 500 },
							choices: [
								{
									finish_reason: "stop",
									message: {
										content: JSON.stringify({
											overview: {
												synopsis: "A bird visits.",
												author: "",
												genre: "fiction",
											},
											ideas,
										}),
									},
								},
							],
						});
					},
				}),
		);
	const result = await run(false);
	expect(result.overview?.genre).toBe("fiction");
	expect(result.ideas[3]?.chapter).toBe("Ch 60");
	expect(
		result.ideas.every((i) => blocks[i.block]?.text.includes(i.quote)),
	).toBe(true);
	await expect(run(true)).rejects.toThrow("Invalid or incomplete");
});

test("skip front matter and preserve exact PDF text without the running header", () => {
	const pages = [
		{ chapter: "Title", text: "Project Gutenberg ".repeat(20), page: 1 },
		...blocks.slice(0, 6).map((b, i) => ({
			...b,
			page: i + 2,
			text: "C O N S T I T U T I O N O F T H E U S " + b.text.repeat(8),
		})),
	];
	for (const { text, block } of passages(pages, 5, 0, false)) {
		expect(block).toBeGreaterThan(0);
		expect(text.startsWith("A small bird")).toBe(true);
		expect(pages[block]!.text).toContain(text);
		expect(text.length).toBeLessThanOrEqual(550);
	}
});
