import { test, expect } from "bun:test";
import { flux, bulbul, speechKey } from "./speech";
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
test("Flux opts out, sends Hindi to Divya and rejects corrupt audio", async () => {
	let called = false;
	await expect(
		flux(clip, "test", async (url, options) => {
			called = true;
			expect(url).toContain("mip_opt_out=true");
			expect(url).toContain("flux-divya-hi");
			expect(options.redirect).toBe("error");
			return new Response("invalid");
		}),
	).rejects.toThrow("audio");
	expect(called).toBe(true);
});
test("credit exhaustion stops synthesis", async () => {
	await expect(
		bulbul(clip, "secret", async () => new Response("secret", { status: 402 })),
	).rejects.toThrow("HTTP 402");
});
test("an incomplete last frame is never accepted for storage", async () => {
	const audio = new Uint8Array(144 * 6);
	for (let i = 0; i < audio.length; i += 144)
		audio.set([255, 243, 100, 196], i);
	expect(
		(await flux(clip, "test", async () => new Response(audio))).length,
	).toBe(audio.length);
	await expect(
		flux(clip, "test", async () => new Response(audio.slice(0, -1))),
	).rejects.toThrow("audio");
});
test("partial streams ending at frame boundaries are blocked", async () => {
	const audio = new Uint8Array(144 * 6);
	for (let i = 0; i < audio.length; i += 144)
		audio.set([255, 243, 100, 196], i);
	await expect(
		flux(clip, "test", async () => new Response(audio, { status: 206 })),
	).rejects.toThrow();
	await expect(
		flux(
			clip,
			"test",
			async () =>
				new Response(audio, {
					headers: { "content-range": "bytes 0-863/900" },
				}),
		),
	).rejects.toThrow();
});
