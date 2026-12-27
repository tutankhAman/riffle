import { mkdir } from "node:fs/promises";
import { bulbul } from "@riffle/ai/speech";
import { conversationQuestion, followUp } from "@riffle/core/conversation";
import { editorialCopy } from "@riffle/db/editorial";
import edition from "../../../../catalog/romance/pride-and-prejudice/edition.json" with {
	type: "json",
};

// Explicit publishing only. Reuse identical recordings after an interruption.
async function publish() {
	const key = process.env.SARVAM_API_KEY;
	if (!key || process.env.CI || !process.argv.includes("--publish"))
		throw Error("Set a local Bulbul limit and use --publish");
	const folder = "apps/web/src/recall/questions";
	await mkdir(folder, { recursive: true });
	for (const locale of ["en", "hi"] as const) {
		const texts = edition.ideas.map((idea) => {
			const text = conversationQuestion(
				idea.id,
				editorialCopy(idea.id)?.prompt ?? idea.prompt,
				locale,
			);
			if (!text) throw Error("Unknown question");
			return [idea.id, text] as const;
		});
		for (const [idea, text] of [
			...texts,
			["detail", followUp[locale]] as const,
		]) {
			const file = folder + "/" + idea + "-" + locale + ".mp3";
			const revision = new Bun.CryptoHasher("sha256")
				.update(text)
				.digest("hex");
			const cache = ".riffle/previews/" + revision + ".mp3";
			await mkdir(".riffle/previews", { recursive: true });
			if (!(await Bun.file(cache).exists())) {
				await Bun.write(
					cache,
					await bulbul(
						{ locale, text, scope: edition.id, idea: "question-" + idea },
						key,
					),
				);
			}
			await Bun.write(file, Bun.file(cache));
			console.log("Published", locale, idea);
		}
	}
}
if (import.meta.main) await publish();
