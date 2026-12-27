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
	const run = (text: string, source = "He had not.", corrected = text) =>
		translateCopy(
			{ text: source },
			"hi",
			"reader",
			ledger,
			"test",
			undefined,
			async (_, init) => {
				const messages = JSON.parse(String(init.body)).messages;
				if (messages.length === 2) {
					expect(messages[1].content).toBe(text);
				} else {
					expect(messages[1].content).toContain("Have you heard?");
					expect(messages.at(-1).content).toBe("He had not.");
				}
				return Response.json({
					usage: { prompt_tokens: 100, completion_tokens: 40 },
					choices: [
						{
							finish_reason: "stop",
							message: { content: messages.length === 2 ? corrected : text },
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
		await expect(run("उन्होंने नहीं सुना था।", "III. He had not.")).resolves.toEqual(
			{ text: "III. उन्होंने नहीं सुना था।" },
		);
		await expect(
			run("उन्होंने नहीं सुना था, said he.", "IV. He had not.", "उन्होंने नहीं सुना था।"),
		).resolves.toEqual({ text: "IV. उन्होंने नहीं सुना था।" });
		await expect(run("उन्होंने impatiently जवाब दिया।")).rejects.toThrow(
			"Invalid translation",
		);
		expect(ledger.total()).toBe(6 * 2400);
	} finally {
		ledger.close();
	}
});
