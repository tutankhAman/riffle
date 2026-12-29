import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import {
	digest,
	storePublic,
	writeManifest,
	root,
} from "../worker/src/publish/publicMedia";
import art from "./src/feed/art.json";

const dir = resolve(root, "apps/web/src/feed");
const thumbs = resolve(dir, "thumbs");
async function thumbnail(key: string, bytes: Buffer) {
	if (
		!/^art\/[a-f0-9]{64}\.webp$/.test(key) ||
		key !== "art/" + digest(bytes) + ".webp"
	)
		throw Error("Unexpected illustration");
	const image = await sharp(bytes)
		.resize({ width: 400, withoutEnlargement: true })
		.webp({ quality: 80 })
		.toBuffer();
	mkdirSync(thumbs, { recursive: true });
	writeFileSync(resolve(thumbs, key.slice(4)), image);
}
const [action, id, cover, print] = process.argv.slice(2);
if (action === "--publish" && id && /^[a-z0-9-]+$/.test(id) && cover && print) {
	const jpg = readFileSync(cover);
	const webp = readFileSync(print);
	if (
		(await sharp(jpg).metadata()).format !== "jpeg" ||
		(await sharp(webp).metadata()).format !== "webp"
	)
		throw Error("Expected a JPEG cover and WebP illustration");
	const covers = "art/" + digest(jpg) + ".jpg";
	const prints = "art/" + digest(webp) + ".webp";
	await Promise.all([storePublic(covers, jpg), storePublic(prints, webp)]);
	await thumbnail(prints, webp);
	writeManifest(resolve(dir, "art.json"), { ...art, [id]: { covers, prints } });
	console.log("Verified R2 art for", id);
} else if (action === "--restore-thumbs") {
	const pending = Object.values(art);
	async function next() {
		for (let entry = pending.pop(); entry; entry = pending.pop()) {
			const { mediaOrigin } = await import("./src/mediaOrigin");
			const response = await fetch(mediaOrigin + "/" + entry.prints, {
				signal: AbortSignal.timeout(20000),
			});
			if (!response.ok) throw Error("Illustration HTTP " + response.status);
			await thumbnail(entry.prints, Buffer.from(await response.arrayBuffer()));
		}
	}
	await Promise.all(Array.from({ length: 4 }, next));
} else
	throw Error("Use --publish book-id cover.jpg print.webp or --restore-thumbs");
