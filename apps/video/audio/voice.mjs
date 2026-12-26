import { bulbul } from "../../../packages/ai/src/speech";
import catalog from "../studio/src/classics.json";
const text = catalog[2].setup;
if (
	text !==
	"A masked client arrives at Baker Street and refuses to give his real name. Holmes has already taken a close look at the man's stationery."
)
	throw Error("Unexpected quote");
const file = Bun.file("apps/video/audio/holmes-setup-sarvam-en.mp3");
if (!(await file.exists())) {
	const bytes = await bulbul(
		{
			locale: "en",
			text,
			scope: "video",
			idea: "the-adventures-of-sherlock-holmes-v1-1-setup",
		},
		process.env.SARVAM_API_KEY,
	);
	await Bun.write(file, bytes);
}
