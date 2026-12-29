import { gunzipSync } from "node:zlib";
import { resolve } from "node:path";
import { downloadRelease } from "../../scripts/download-release";
import { variantPath } from "./src/feed/variants";
import art from "./src/feed/art.json";
import variants from "./src/feed/variants.json";

// Materialize the verified pack as individual same-origin, cacheable images.
// A browser only requests the books visible on that page.
export async function webArt() {
	const packed = await downloadRelease(
		resolve(process.cwd(), "../.."),
		variants.sha256,
	);
	const files: Record<string, string> = JSON.parse(
		gunzipSync(packed).toString(),
	);
	const assets = [];
	for (const [id, entry] of Object.entries(art)) {
		for (const kind of ["covers", "prints"] as const) {
			const fileName = variantPath(id, kind);
			if (!fileName) continue;
			const value = files[entry[kind]];
			if (!value) throw Error("Rebuild the image pack for " + id + " " + kind);
			assets.push({ fileName, source: Buffer.from(value, "base64") });
		}
	}
	return assets;
}
