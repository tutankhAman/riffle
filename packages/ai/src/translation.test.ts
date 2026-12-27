import { expect, test } from "bun:test";
import { Ledger } from "./budget";
import { translateCopy } from "./translation";

test("translated fields stay aligned and invalid results still settle their usage", async () => {
	const ledger = new Ledger(":memory:", 5);
	const run = (copy: unknown) =>
		translateCopy(
			{ setup: "It rained.", hook: "Why?" },
			"ta",
			"book",
			ledger,
			"test",
			undefined,
			async (url, init) => {
				expect(url).toBe("https://api.sarvam.ai/v2/chat/completions");
				expect(JSON.parse(String(init.body)).model).toBe("sarvam-105b");
				return Response.json({
					usage: { prompt_tokens: 100, completion_tokens: 40 },
					choices: [
						{
							finish_reason: "stop",
							message: { content: JSON.stringify(copy) },
						},
					],
				});
			},
		);
	try {
		const valid = { setup: "மழை பெய்தது.", hook: "ஏன்?" };
		expect(await run(valid)).toEqual(valid);
		for (const invalid of [
			{ ...valid, hook: "Why?" },
			{ setup: valid.setup },
			{ ...valid, extra: "ஏன்?" },
		])
			await expect(run(invalid)).rejects.toThrow();
		expect(ledger.total()).toBe(4 * 2400);
	} finally {
		ledger.close();
	}
});

test("Hindi prose uses preceding dialogue as context and rejects leftover English", async () => {
	const ledger = new Ledger(":memory:", 5);
	const run = (text: string) =>
		translateCopy(
			{ text: "He had not." },
			"hi",
			"reader",
			ledger,
			"test",
			undefined,
			async (_, init) => {
				const messages = JSON.parse(String(init.body)).messages;
				expect(messages[1].content).toContain("Have you heard?");
				return Response.json({
					usage: { prompt_tokens: 100, completion_tokens: 40 },
					choices: [
						{
							finish_reason: "stop",
							message: { content: text },
						},
					],
				});
			},
			"Have you heard?",
		);
	try {
		await expect(run("उन्होंने नहीं सुना था।")).resolves.toEqual({
			text: "उन्होंने नहीं सुना था।",
		});
		await expect(run("उन्होंने impatiently जवाब दिया।")).rejects.toThrow(
			"Invalid translation",
		);
	} finally {
		ledger.close();
	}
});
