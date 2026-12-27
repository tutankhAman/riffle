import { mkdir, readFile, rename } from "node:fs/promises";
import { bulbul, comparisonClip, mp3 } from "@riffle/ai/speech";
import { narrationLocales } from "@riffle/core/languages";
import samples from "../../../api/src/comparisons.json" with { type: "json" };

const directory = "apps/web/src/notes/recordings";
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
		mp3(await readFile(path));
		checked++;
	}
}
console.log("Verified", checked, "translation recordings");
