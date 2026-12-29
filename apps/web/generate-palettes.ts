// Extract when publishing new covers so the feed never waits for image decoding or canvas work.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { extractColorsFromImageData } from "extract-colors";
import { decode } from "jpeg-js";

import art from "./src/feed/art.json";
import { artUrl } from "./src/feed/art";
import { createHash } from "node:crypto";

const feed = join(import.meta.dir, "src/feed");
const generated = join(feed, "palette.generated.json");
const channels = (hex: string) =>
	[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

function hex(values: number[]) {
	return (
		"#" +
		values
			.map((value) => Math.round(value).toString(16).padStart(2, "0"))
			.join("")
	);
}

export function overWhite(color: string, opacity: number) {
	return hex(channels(color).map((v) => 255 + (v - 255) * opacity));
}

function luminance(color: string) {
	const weights = [0.2126, 0.7152, 0.0722];
	return channels(color).reduce((sum, byte, index) => {
		const c = byte / 255;
		return (
			sum +
			(c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) *
				weights[index]!
		);
	}, 0);
}

export function contrast(a: string, b: string) {
	const x = luminance(a) + 0.05,
		y = luminance(b) + 0.05;
	return Math.max(x, y) / Math.min(x, y);
}

function palette(file: string, bytes: Uint8Array) {
	const { width, height, data } = decode(bytes, {
		useTArray: true,
		maxResolutionInMP: 4,
	});
	const swatches = extractColorsFromImageData(
		{
			width,
			height,
			data: new Uint8ClampedArray(
				data.buffer,
				data.byteOffset,
				data.byteLength,
			),
		},
		{ distance: 0.11, pixels: 100000 },
	);
	// Prefer a large area of color. A mostly black border or title panel
	// should not hide a smaller, strongly pigmented part of the artwork.
	const score = (swatch: (typeof swatches)[number]) =>
		swatch.intensity * Math.sqrt(swatch.area);
	const strongest = swatches.sort((a, b) => score(b) - score(a))[0];
	if (!strongest) throw Error("No cover colors in " + file);
	// Bindings follow the largest region, even on parchment or black jackets.
	const dominant = swatches.reduce(
		(best, sample) => (sample.area > best.area ? sample : best),
		strongest,
	).hex;
	const seed = channels(score(strongest) < 0.05 ? dominant : strongest.hex);
	const min = Math.min(...seed);
	const range = Math.max(...seed) - min;
	// Preserve the sampled hue without turning near-gray jackets into neon.
	const hue = seed.map((v) => (v - min) / Math.max(range, 1));
	const shade = hex(hue.map((v) => 10 + v * 19));
	const lightestBackdrop = overWhite(shade, 0.78);
	const chroma = Math.min(138, range * 1.8);
	const peak = Math.min(255, 232 + range / 2);
	const tint = hex(hue.map((v) => peak - chroma * (1 - v)));
	let accent = tint;
	for (
		let step = 1;
		step <= 50 && contrast(accent, lightestBackdrop) < 4.65;
		step++
	) {
		accent = overWhite(tint, 1 - step / 50);
	}
	return {
		shade,
		dominant,
		darkInk: contrast(dominant, "#241b14") > contrast(dominant, "#fff3d6"),
		accent,
		ink: overWhite(accent, 0.1),
		muted: overWhite(accent, 0.46),
	};
}

// Similar covers can quantize to the same tint. Lighten only collisions,
// retaining the source hue and contrast against the dark card.
export function distinctAccents(
	colors: Record<string, ReturnType<typeof palette>>,
) {
	const seen = new Set<string>();
	for (const entry of Object.values(colors)) {
		const seed = entry.accent;
		for (let step = 1; seen.has(entry.accent); step++) {
			if (step > 20) throw Error("Choose a distinct jacket accent");
			entry.accent = overWhite(seed, 1 - step / 20);
			entry.ink = overWhite(entry.accent, 0.1);
			entry.muted = overWhite(entry.accent, 0.46);
		}
		seen.add(entry.accent);
	}
	return colors;
}

async function generatePalettes() {
	const result: Record<string, ReturnType<typeof palette>> = {};
	for (const [id, entry] of Object.entries(art)) {
		const response = await fetch(artUrl(id, "covers")!, {
			signal: AbortSignal.timeout(20000),
		});
		const bytes = await response.bytes();
		const hash = createHash("sha256").update(bytes).digest("hex");
		if (!response.ok || entry.covers !== "art/" + hash + ".jpg")
			throw Error("Invalid cover " + id);
		result[id] = palette(id, bytes);
	}
	return distinctAccents(result);
}

if (import.meta.main) {
	if (process.argv.includes("--check")) {
		const colors = JSON.parse(readFileSync(generated, "utf8"));
		if (
			JSON.stringify(Object.keys(colors).sort()) !==
			JSON.stringify(Object.keys(art).sort())
		)
			throw Error("Run bun --cwd apps/web run palettes");
	} else
		writeFileSync(
			generated,
			JSON.stringify(await generatePalettes(), null, "\t") + "\n",
		);
}
