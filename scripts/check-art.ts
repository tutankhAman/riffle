import art from "../apps/web/src/feed/art.json";
import { artUrl } from "../apps/web/src/feed/art";
import { createHash } from "node:crypto";

const pending = Object.keys(art);
async function verify() {
	for (let id = pending.pop(); id; id = pending.pop()) {
		for (const kind of ["covers", "prints"] as const) {
			const url = artUrl(id, kind)!;
			const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
			if (!response.ok) throw Error(response.status + " " + url);
			const hash = createHash("sha256")
				.update(await response.bytes())
				.digest("hex");
			if (!url.endsWith("/" + hash + (kind === "covers" ? ".jpg" : ".webp")))
				throw Error("Mismatch " + url);
		}
		console.log("Verified", id);
	}
}
await Promise.all(Array.from({ length: 4 }, verify));
