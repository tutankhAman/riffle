import { publishSpeech } from "./publicMedia";
import { mkdir, readFile, rename } from "node:fs/promises";
import { bulbul, comparisonClip, mp3 } from "@riffle/ai/speech";
import { narrationLocales } from "@riffle/core/languages";
import samples from "../../../api/src/comparisons.json" with { type: "json" };

import { publishedAudio } from "../../../web/src/publishedAudio";
import { digest } from "./publicMedia";
const directory = ".riffle/comparison-audio";
const files = new Map<string, Uint8Array>();
const publish = process.argv.includes("--publish");
if (publish === process.argv.includes("--check"))
	throw Error("Use --check or --publish");
if (publish) await mkdir(directory, { recursive: true });
let checked = 0;
for (const sample of samples) {
	for (const locale of narrationLocales) {
		if (locale === "en") continue;
		const { clip, file } = comparisonClip(
			sample.edition,
			locale,
			sample.translations[locale],
		);
		const url = publishedAudio("comparisons", file);
		if (url) {
			const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
			if (!response.ok) throw Error("Comparison HTTP " + response.status);
			const bytes = Buffer.from(await response.arrayBuffer());
			mp3(bytes);
			if (!url.endsWith(digest(bytes) + ".mp3"))
				throw Error("Unexpected comparison bytes");
			checked++;
			continue;
		}
		if (!publish) throw Error("Missing recording " + file);
		const path = directory + "/" + file;
		if (publish && !(await Bun.file(path).exists())) {
			const key = process.env.SARVAM_API_KEY;
			if (!key || process.env.CI)
				throw Error("Set local Bulbul credentials to publish");
			const bytes = await bulbul(clip, key);
			await Bun.write(path + ".tmp", bytes);
			await rename(path + ".tmp", path);
			console.log("Published", file);
		}
		const data = await readFile(path);
		mp3(data);
		files.set(file, data);
		checked++;
	}
}
if (files.size) await publishSpeech("comparisons", files);
console.log("Verified", checked, "translation recordings");
