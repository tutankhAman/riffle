import { test, expect } from "bun:test";
import { developmentAudio } from "./jobs";
test("production, CI, remote origins and default settings cannot use development audio", () => {
	const local = "http://127.0.0.1:4175";
	const enabled = {
		RIFFLE_AUDIO_MODE: "development",
		RIFFLE_DEEPGRAM_ENABLED: "true",
	};
	expect(developmentAudio(local, enabled)).toBe(true);
	expect(developmentAudio(local, {})).toBe(false);
	expect(developmentAudio("https://example.org", enabled)).toBe(false);
	expect(developmentAudio(local, { ...enabled, CI: "true" })).toBe(false);
	expect(developmentAudio(local, { ...enabled, NODE_ENV: "production" })).toBe(
		false,
	);
});
