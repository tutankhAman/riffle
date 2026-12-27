import { expect, test } from "bun:test";
import { comparisonKey, compareText, selectedText } from "./compare";
import { signConversation } from "./conversation";
import { localWeek } from "./weekly";
import { followUp } from "@riffle/core/conversation";

test("selection uses a bounded UTF-16 range that never splits a surrogate pair", () => {
	const phrase = "A📖भारत";
	expect(selectedText(phrase, 1, 3)).toBe("📖");
	expect(selectedText(phrase, 3, phrase.length)).toBe("भारत");
	for (const [a, b] of [
		[1, 2],
		[2, 5],
		[0, 999],
		[-1, 2],
		[1, 1],
		[0, 1.5],
	] as const)
		expect(selectedText(phrase, a, b)).toBeUndefined();
	expect(selectedText("   ", 0, 2)).toBeUndefined();
	expect(selectedText("x".repeat(2001), 0, 2001)).toBeUndefined();
	expect(selectedText("x".repeat(2000), 0, 2000)).toHaveLength(2000);
	const key = comparisonKey("book-v1", 3, 1, 3, "📖", "en", "hi");
	expect(key).not.toBe(comparisonKey("book-v2", 3, 1, 3, "📖", "en", "hi"));
	expect(key).not.toBe(comparisonKey("book-v1", 3, 1, 3, "📖", "en", "mr"));
	expect(key).not.toBe(comparisonKey("book-v1", 2, 1, 3, "📖", "en", "hi"));
	expect(key).not.toBe(comparisonKey("book-v1", 3, 1, 3, "ok", "en", "hi"));
});
test("Translate uses the provider Odia code and keeps the response private on failure", async () => {
	const signal = new AbortController().signal;
	const translated = await compareText(
		"key",
		"hello",
		"en",
		"od",
		signal,
		async (req) => {
			expect(req.headers.get("api-subscription-key")).toBe("key");
			expect(req.redirect).toBe("error");
			expect(await req.json()).toEqual({
				model: "sarvam-translate:v1",
				input: "hello",
				source_language_code: "en-IN",
				target_language_code: "od-IN",
			});
			return Response.json({ translated_text: " ନମସ୍କାର " });
		},
	);
	expect(translated).toBe("ନମସ୍କାର");
	await expect(
		compareText(
			"key",
			"hello",
			"en",
			"od",
			signal,
			async () => new Response("private error", { status: 429 }),
		),
	).rejects.toThrow("Translate HTTP 429");
});

test("agent signing preserves the signature and exposes no API key, reference or reader identity", async () => {
	const config = {
		org: "test-org",
		workspace: "test-workspace",
		app: "test-app",
		version: 2,
		key: "server-secret",
	};
	const signal = new AbortController().signal;
	const url = "wss://calls.sarvam.ai/v1/call?signature=a+b%2Fc%3D";
	const session = await signConversation(
		config,
		"Question",
		"hi",
		signal,
		async (req) => {
			expect(req.url).toBe(
				"https://apps.sarvam.ai/api/app-runtime/orgs/test-org/workspaces/test-workspace/apps/test-app/url?interaction_type=call&version=2",
			);
			expect(req.redirect).toBe("error");
			expect(req.headers.get("x-api-key")).toBe(config.key);
			return Response.json({
				url,
				reference_id: "private-id",
				secret: config.key,
			});
		},
	);
	expect(session.url.startsWith(url + "&")).toBe(true);
	expect(session.followUp).toBe(followUp.hi);
	expect(new URL(session.url).searchParams.get("input_sample_rate")).toBe(
		"16000",
	);
	expect(JSON.stringify(session)).not.toContain("private-id");
	expect(JSON.stringify(session)).not.toContain(config.key);
	for (const bad of [
		"ws://calls.sarvam.ai",
		"wss://calls.sarvam.ai.example.com",
		"wss://user@calls.sarvam.ai",
		"wss://calls.sarvam.ai:9999",
		"wss://calls.sarvam.ai/path#fragment",
	]) {
		await expect(
			signConversation(config, "q", "en", signal, async () =>
				Response.json({ url: bad, reference_id: "ref" }),
			),
		).rejects.toThrow("Untrusted");
	}
});
test("weekly UTC scheduling respects the reader’s offset on either side of Monday", () => {
	const instant = Date.parse("2026-12-27T18:30:00Z");
	const india = localWeek(instant, -330);
	expect(india.week).toBe("2026-12-28");
	expect(india.nextAt.toISOString()).toBe("2027-01-03T18:30:00.000Z");
	expect(localWeek(instant - 1, -330).week).toBe("2026-12-21");
	expect(localWeek(instant, 480).nextAt.toISOString()).toBe(
		"2026-12-28T08:00:00.000Z",
	);
});
