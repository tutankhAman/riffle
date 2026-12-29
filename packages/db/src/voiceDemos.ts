import { Buffer } from "node:buffer";
import {
	narrationLocales,
	readerVoiceIds,
	readerVoices,
} from "@riffle/core/languages";
import type { Database } from "./index";
import { voiceDemos } from "./schema";

// Install the prerecorded samples. Neither installation nor playback can invoke TTS.
export async function seedVoiceDemos(db: Database) {
	const existing = await db
		.select({ speaker: voiceDemos.speaker, locale: voiceDemos.locale })
		.from(voiceDemos);
	const rows = [];
	for (const locale of narrationLocales)
		for (const id of readerVoiceIds) {
			const speaker = readerVoices[id].speaker;
			if (
				existing.some((row) => row.locale === locale && row.speaker === speaker)
			)
				continue;
			const file = Bun.file(
				import.meta.dir + "/voice-demos/" + locale + "-" + id + ".mp3",
			);
			const audio = Buffer.from(await file.arrayBuffer()).toString("base64");
			rows.push({ speaker, locale, audio });
		}
	if (rows.length)
		await db.insert(voiceDemos).values(rows).onConflictDoNothing();
}
