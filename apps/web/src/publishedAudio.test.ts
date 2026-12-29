import { expect, test } from "bun:test";
import { publishedAudio } from "./publishedAudio";
import speech from "./speech.json";
import preview from "./reader/previews/preview.json";
import { mediaOrigin } from "./mediaOrigin";

test("only publisher-approved speech keys resolve, including both preview languages", () => {
	for (const group of ["questions", "comparisons", "previews"] as const) {
		const entries = Object.entries(speech[group]);
		expect(entries.length).toBeGreaterThan(0);
		for (const [name, key] of entries) {
			expect(
				key.startsWith("public-audio/" + group + "/" + name.slice(0, -4) + "-"),
			).toBe(true);
			expect(key).toMatch(/-[a-f0-9]{64}\.mp3$/);
			expect(publishedAudio(group, name)).toBe(mediaOrigin + "/" + key);
		}
		for (const name of [
			"constructor",
			"__proto__",
			"../private/file.mp3",
			"unknown.mp3",
		]) {
			expect(publishedAudio(group, name)).toBeUndefined();
		}
	}
	for (const { locale } of preview.tracks)
		expect(
			publishedAudio("previews", preview.edition + "-" + locale + ".mp3"),
		).toBeDefined();
});
