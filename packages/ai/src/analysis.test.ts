import { Ledger } from "./budget";
import { expect, test } from "bun:test";
import { analyze, AnalysisError } from "./analysis";

const idea = {
	block: 0,
	quote: "She opened the door.",
	hook: "What waited beyond the door?",
	hookHi: "दरवाज़े के पीछे क्या था?",
	reveal: "She found an empty room.",
	topic: "Curiosity",
	prompt: "What did she find?",
	answer: "An empty room.",
};
const request = {
	ledger: new Ledger(":memory:", 100),
	bookId: "demo",
	key: "mock-secret",
	title: "Hidden",
	blocks: ["She opened the door. She found an empty room."],
	count: 1,
	maxTokens: 5000,
};
const usage = { input: 103, output: 57 };
const reply = (ideas: unknown[] = [idea], finish = "stop") => ({
	usage: {
		prompt_tokens: 103,
		completion_tokens: 57,
		completion_tokens_details: { reasoning_tokens: 5 },
	},
	choices: [
		{ finish_reason: finish, message: { content: JSON.stringify({ ideas }) } },
	],
});

test("sends a bounded JSON proposal request and preserves total billed usage", async () => {
	const result = await analyze({
		...request,
		fetch: async (url, init) => {
			expect(url).toBe("https://api.sarvam.ai/v2/chat/completions");
			expect(init.redirect).toBe("error");
			expect(init.signal).toBeInstanceOf(AbortSignal);
			expect(new Headers(init.headers).get("api-subscription-key")).toBe(
				request.key,
			);
			const body = JSON.parse(String(init.body));
			expect(body).toMatchObject({
				model: "sarvam-105b",
				max_tokens: 5000,
				reasoning_effort: null,
				response_format: { type: "json_object" },
			});
			expect(body.messages[0].content).not.toContain(request.title);
			expect(body.messages[1].content).toContain(request.blocks[0]!);
			return Response.json(reply());
		},
	});
	expect(result).toEqual({ ideas: [idea], usage });
});

test("rejects invalid proposals with exact usage even after truncation", async () => {
	for (const response of [
		reply([{ ...idea, block: 1 }]),
		reply([{ ...idea, quote: "she opened the door." }]),
		reply([{ ...idea, hookHi: "English" }]),
		reply([{ ...idea, answer: " " }]),
		reply([]),
		reply([idea], "length"),
	]) {
		await expect(
			analyze({ ...request, fetch: async () => Response.json(response) }),
		).rejects.toMatchObject({ usage });
	}
});

test("reports failures safely without retrying or fabricating usage", async () => {
	const sensitive = request.key + request.blocks[0];
	for (const failure of [
		() => Response.json({ ...reply(), usage: null }),
		() => new Response(sensitive, { status: 402 }),
		() => new Response(sensitive),
		() => {
			throw new DOMException(sensitive, "TimeoutError");
		},
	]) {
		let calls = 0;
		const error = await analyze({
			...request,
			fetch: async () => {
				calls++;
				return failure();
			},
		}).catch((e: unknown) => e);
		expect(calls).toBe(1);
		expect(error).toBeInstanceOf(AnalysisError);
		expect(error).not.toHaveProperty("cause");
		expect(String(error)).not.toContain(request.key);
		expect((error as AnalysisError).usage).toBeUndefined();
	}
});

test("invalid input fails before any request", async () => {
	let calls = 0;
	for (const invalid of [
		{ count: 0 },
		{ count: 31 },
		{ blocks: [] },
		{ blocks: ["ह".repeat(40000)] },
		{ maxTokens: 0 },
		{ key: " " },
	]) {
		await expect(
			analyze({
				...request,
				...invalid,
				fetch: async () => {
					calls++;
					return Response.json(reply());
				},
			}),
		).rejects.toBeInstanceOf(AnalysisError);
	}
	expect(calls).toBe(0);
});

test("duplicate hooks cannot fill a requested batch", async () => {
	await expect(
		analyze({
			...request,
			count: 2,
			fetch: async () => Response.json(reply([idea, idea])),
		}),
	).rejects.toMatchObject({ usage });
});
test("insufficient 105B budget makes no provider call", async () => {
	const ledger = new Ledger(":memory:", 0.1);
	let calls = 0;
	await expect(
		analyze({
			...request,
			ledger,
			fetch: async () => {
				calls++;
				return Response.json(reply());
			},
		}),
	).rejects.toThrow("budget");
	expect(calls).toBe(0);
	ledger.close();
});
test("a rejected proposal settles the reported token receipt", async () => {
	const ledger = new Ledger(":memory:", 10);
	await expect(
		analyze({
			...request,
			ledger,
			fetch: async () => Response.json(reply([])),
		}),
	).rejects.toThrow();
	expect(ledger.total()).toBe(103 * 12 + 57 * 30);
	ledger.close();
});
