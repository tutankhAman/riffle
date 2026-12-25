// Extract once at build time so the feed never waits for image decoding or canvas work.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { extractColorsFromImageData } from "extract-colors";
import { decode } from "jpeg-js";

const feed = join(import.meta.dir, "src/feed");
const covers = join(feed, "covers");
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

function palette(file: string) {
	const { width, height, data } = decode(readFileSync(file), {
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
	// Muted covers have no strong accent. Keep their most common tone.
	const dominant =
		score(strongest) < 0.05
			? swatches.reduce(
					(best, sample) => (sample.area > best.area ? sample : best),
					strongest,
				)
			: strongest;
	const seed = channels(dominant.hex);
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
		accent,
		ink: overWhite(accent, 0.1),
		muted: overWhite(accent, 0.46),
	};
}

export function generatePalettes() {
	return Object.fromEntries(
		readdirSync(covers)
			.filter((name) => name.endsWith(".jpg"))
			.sort()
			.map((name) => [name.slice(0, -4), palette(join(covers, name))] as const),
	);
}

if (import.meta.main) {
	const content = JSON.stringify(generatePalettes(), null, "\t") + "\n";
	if (process.argv.includes("--check")) {
		if (readFileSync(generated, "utf8") !== content)
			throw Error("Cover colors changed. Run bun --cwd apps/web run palettes.");
	} else writeFileSync(generated, content);
}
