// Run with Bun on the publishing machine. No network or provider credentials required.
import sharp from "sharp";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import art from "./src/feed/art.json";

const dir = process.argv[2] ?? "";
if (!dir)
	throw Error("Pass the directory of original art files named by SHA-256");
const digest = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
async function original(key: string) {
	const bytes = await Bun.file(join(dir, key.slice(4))).bytes();
	if (!key.includes(digest(bytes))) throw Error("Invalid original " + key);
	return bytes;
}

// Compare local contrast and luminance in 8×8 windows at the displayed resolution.
function similarity(reference: Buffer, decoded: Buffer, width: number) {
	if (reference.length !== decoded.length)
		throw Error("Image dimensions changed");
	let sum = 0,
		count = 0;
	for (let y = 0; y + 8 <= reference.length / width; y += 8) {
		for (let x = 0; x + 8 <= width; x += 8) {
			let a = 0,
				b = 0,
				aa = 0,
				bb = 0,
				ab = 0;
			for (let i = y; i < y + 8; i++)
				for (let j = x; j < x + 8; j++) {
					const p = reference[i * width + j]!,
						q = decoded[i * width + j]!;
					a += p;
					b += q;
					aa += p * p;
					bb += q * q;
					ab += p * q;
				}
			a /= 64;
			b /= 64;
			sum +=
				((2 * a * b + 6.5025) * (2 * (ab / 64 - a * b) + 58.5225)) /
				((a * a + b * b + 6.5025) *
					(aa / 64 - a * a + bb / 64 - b * b + 58.5225));
			count++;
		}
	}
	return sum / count;
}
const gray = (b: Uint8Array) => sharp(b).greyscale().raw().toBuffer();
const widths = new Map<string, number>();
const pending = Object.entries(art);
const files: Record<string, string> = {};
async function generate() {
	for (let pair = pending.pop(); pair; pair = pending.pop()) {
		const [id, entry] = pair;
		const jpg = await original(entry.covers);
		const cover = sharp(jpg).resize({ width: 160, withoutEnlargement: true });
		const width = (await cover.metadata()).width;
		widths.set(id, width);
		const target = await cover.clone().greyscale().raw().toBuffer();
		let jacket = await cover
			.clone()
			.webp({ quality: 86, effort: 6 })
			.toBuffer();
		if (similarity(target, await gray(jacket), 160) < 0.965)
			jacket = await cover.clone().webp({ quality: 94, effort: 6 }).toBuffer();
		if (
			width > 160 &&
			jacket.length < jpg.length &&
			similarity(target, await gray(jacket), 160) >= 0.965
		)
			files[entry.covers] = jacket.toString("base64");
		const print = await original(entry.prints);
		const webp = await Bun.file(
			join(import.meta.dir, "src/feed/thumbs", entry.prints.slice(4)),
		).bytes();
		const panel = sharp(print).resize(400);
		const ref = await panel.clone().greyscale().raw().toBuffer();
		const baseline = similarity(ref, await gray(webp), 400);
		let score = baseline,
			bytes = webp.length;
		for (const quality of [58, 60, 62, 64]) {
			const candidate = await panel
				.clone()
				.avif({ quality, effort: 6, chromaSubsampling: "4:2:0" })
				.toBuffer();
			if (candidate.length >= webp.length * 0.97) break;
			const result = similarity(ref, await gray(candidate), 400);
			if (result >= baseline) {
				files[entry.prints] = candidate.toString("base64");
				score = result;
				bytes = candidate.length;
				break;
			}
		}
		console.log(
			id,
			jpg.length,
			Math.min(jpg.length, jacket.length),
			webp.length,
			bytes,
			baseline,
			score,
			similarity(target, await gray(jacket), 160),
		);
	}
}
await Promise.all(Array.from({ length: 4 }, generate));
const blob = gzipSync(JSON.stringify(files, Object.keys(files).sort()));
const sha256 = digest(blob);
await Bun.write(".riffle/" + sha256 + ".json.gz", blob);
await Bun.write(
	join(import.meta.dir, "src/feed/variants.json"),
	JSON.stringify(
		{
			sha256,
			cards: Object.keys(art).filter(
				(id) => files[art[id as keyof typeof art].prints],
			),
			coverWidths: Object.fromEntries(
				Object.keys(art).map((id) => [id, widths.get(id)]),
			),
			originalCovers: Object.keys(art).filter(
				(id) => !files[art[id as keyof typeof art].covers],
			),
		},
		null,
		"\t",
	) + "\n",
);
console.log(sha256);
