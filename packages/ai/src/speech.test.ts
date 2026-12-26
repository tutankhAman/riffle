import { test, expect } from "bun:test";
import { fluxURL, bulbulPayload, decodeSpeech, speechKey } from "./speech";
const clip = {
	locale: "hi",
	text: "रास्ता कहाँ जाता है?",
	scope: "public/river-v1",
	idea: "river-1",
} as const;
test("voices, text, owners and providers never share storage keys", () => {
	const key = speechKey("flux", clip);
	for (const change of [
		{ locale: "en" } as const,
		{ scope: "account2" },
		{ text: "क्या?" },
		{ idea: "other" },
	])
		expect(speechKey("flux", { ...clip, ...change })).not.toBe(key);
	expect(speechKey("bulbul", clip)).not.toBe(key);
	expect(key).not.toContain(clip.scope);
});
test("provider requests select the correct language and opt out of training", () => {
	expect(fluxURL("hi")).toContain("flux-divya-hi");
	expect(fluxURL("en")).toContain("mip_opt_out=true");
	for (const locale of ["en", "hi"] as const) {
		expect(bulbulPayload({ ...clip, locale })).toMatchObject({
			language_code: locale + "-IN",
			model: "bulbul:v4-flash",
			speaker: "girish_en_documentary",
		});
	}
});
test("credit exhaustion and corrupt audio stop synthesis", async () => {
	await expect(
		decodeSpeech("bulbul", new Response("secret", { status: 402 })),
	).rejects.toThrow("HTTP 402");
	await expect(decodeSpeech("flux", new Response("invalid"))).rejects.toThrow(
		"audio",
	);
});
test("a partial stream ending on frame boundaries is still blocked", async () => {
	const audio = new Uint8Array(144 * 6);
	for (let i = 0; i < audio.length; i += 144)
		audio.set([255, 243, 100, 196], i);
	expect((await decodeSpeech("flux", new Response(audio))).length).toBe(
		audio.length,
	);
	await expect(
		decodeSpeech("flux", new Response(audio.slice(0, -1))),
	).rejects.toThrow("audio");
	await expect(
		decodeSpeech("flux", new Response(audio, { status: 206 })),
	).rejects.toThrow();
	await expect(
		decodeSpeech(
			"flux",
			new Response(audio, { headers: { "content-range": "bytes 0-863/900" } }),
		),
	).rejects.toThrow();
});

test("Bulbul v4 supports all eleven narration locales with separate cache entries", () => {
	const locales = [
		"en",
		"hi",
		"bn",
		"ta",
		"te",
		"kn",
		"ml",
		"mr",
		"gu",
		"pa",
		"od",
	] as const;
	const keys = new Set<string>();
	for (const locale of locales) {
		const value = { ...clip, locale };
		expect(bulbulPayload(value).language_code).toBe(locale + "-IN");
		keys.add(speechKey("bulbul", value));
	}
	expect(keys.size).toBe(11);
});
