import { expect, test } from "bun:test";
import { generatePalettes, contrast, overWhite } from "../../generate-palettes";
import { coverPalette } from "./palette";

test("each local jacket has a current and legible reel palette", () => {
	const entries = Object.entries(generatePalettes());
	const catalog = import.meta.dir + "/../../../../catalog";
	const books = Array.from(
		new Bun.Glob("*/*/edition.json").scanSync(catalog),
		(path) => path.split("/")[1]!,
	).sort();
	expect(entries.map(([id]) => id).sort()).toEqual(books);
	for (const [id, colors] of entries) {
		expect(coverPalette(id)).toEqual(colors);
		expect(
			Bun.file(import.meta.dir + "/prints/" + id + ".webp").size,
		).toBeGreaterThan(0);
		const { shade, ink, muted, accent } = colors;
		for (const text of [ink, muted, accent]) {
			expect(contrast(text, overWhite(shade, 0.78))).toBeGreaterThanOrEqual(
				4.5,
			);
			expect(contrast(text, shade)).toBeGreaterThanOrEqual(7);
		}
	}
	expect(coverPalette("unknown")).toBeUndefined();
	expect(coverPalette("constructor")).toBeUndefined();
});

test("contrast uses sRGB luminance and the lightest possible overlaid pixel", () => {
	expect(contrast("#000000", "#ffffff")).toBe(21);
	expect(contrast("#ffffff", "#777777")).toBeCloseTo(4.478, 3);
	expect(overWhite("#000000", 0.78)).toBe("#383838");
});
