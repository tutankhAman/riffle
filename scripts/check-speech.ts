import { createHash } from "node:crypto";
import speech from "../apps/web/src/speech.json";
import { mediaOrigin } from "../apps/web/src/mediaOrigin";
const pending = Object.values(speech).flatMap((group) => Object.values(group));
const count = pending.length;
if (Object.values(speech).some((group) => Object.keys(group).length === 0))
	throw Error("Empty speech manifest");
async function verify() {
	for (let key = pending.pop(); key; key = pending.pop()) {
		const url = mediaOrigin + "/" + key;
		const full = await fetch(url, { signal: AbortSignal.timeout(20000) });
		if (
			full.status !== 200 ||
			full.headers.get("content-type") !== "audio/mpeg"
		)
			throw Error("HTTP " + full.status + " " + key);
		const bytes = await full.bytes();
		const hash = createHash("sha256").update(bytes).digest("hex");
		if (!key.endsWith("-" + hash + ".mp3"))
			throw Error("Incorrect audio " + key);
		const range = await fetch(url, {
			headers: { range: "bytes=10-39" },
			signal: AbortSignal.timeout(20000),
		});
		if (
			range.status !== 206 ||
			range.headers.get("content-range") !== "bytes 10-39/" + bytes.length ||
			!Buffer.from(await range.bytes()).equals(bytes.subarray(10, 40))
		)
			throw Error("Invalid range " + key);
	}
}
await Promise.all(Array.from({ length: 5 }, verify));
console.log("Verified full and ranged audio", count);
