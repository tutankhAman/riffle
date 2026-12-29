import { expect, test } from "bun:test";
import { contrast, overWhite } from "../../generate-palettes";
import art from "./art.json";
import { coverPalette } from "./palette";

test("each published jacket has a current and legible reel palette", () => {
	const entries = Object.entries(art);
	const catalog = import.meta.dir + "/../../../../.catalog-cache";
	const books = Array.from(
		new Bun.Glob("*/*/edition.json").scanSync(catalog),
		(path) => path.split("/")[1]!,
	).sort();
	expect(entries.map(([id]) => id).sort()).toEqual(books);
	expect(new Set(entries.map(([id]) => coverPalette(id)?.accent)).size).toBe(
		entries.length,
	);
	for (const [id, keys] of entries) {
		expect(keys.covers).toMatch(/^art\/[a-f0-9]{64}\.jpg$/);
		expect(keys.prints).toMatch(/^art\/[a-f0-9]{64}\.webp$/);
		const thumbnail =
			import.meta.dir + "/thumbs/" + keys.prints.slice("art/".length);
		expect(Bun.file(thumbnail).size).toBeGreaterThan(0);
		const colors = coverPalette(id)!;
		const { shade, ink, muted, accent, dominant, darkInk } = colors;
		expect(dominant).toMatch(/^#[a-f0-9]{6}$/);
		expect(darkInk).toBe(
			contrast(dominant, "#241b14") > contrast(dominant, "#fff3d6"),
		);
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
