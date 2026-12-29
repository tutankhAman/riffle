import speech from "./speech.json";
import { mediaOrigin } from "./mediaOrigin";

// A missing or stale translation must not cause a request for an arbitrary key.
export function publishedAudio(group: keyof typeof speech, file: string) {
	const entries: Record<string, string> = speech[group];
	if (!Object.hasOwn(entries, file)) return;
	const key = entries[file];
	if (key) return mediaOrigin + "/" + key;
}
