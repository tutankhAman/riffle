import { expect, test } from "bun:test";
import { loadCatalog } from "./prepared";
test("prepared library covers eight genres with unique bilingual ideas", async () => {
	const rows = await loadCatalog();
	const groups = new Set(rows.map((r) => r.genre));
	expect(groups.size).toBe(8);
	const originals = rows.filter((row) => row.author === "Riffle");
	for (const group of groups)
		expect(originals.filter((row) => row.genre === group)).toHaveLength(3);
	expect(new Set(rows.map((r) => r.bookId)).size).toBe(31);
	expect(new Set(rows.map((r) => r.depth))).toEqual(
		new Set(["complete", "excerpt"]),
	);
	for (const row of rows) {
		expect(row.ideas).toHaveLength(30);
		if (row.author === "Riffle")
			expect(new Set(row.ideas.map((i) => i.block)).size).toBe(30);
		else {
			expect(row.blocks.length).toBeGreaterThan(100);
			expect(row.provenance).toContain("https://www.gutenberg.org/");
		}
		expect(row.rights.narrate).toBe(true);
	}
	const ideas = rows.flatMap((r) => r.ideas);
	for (const field of ["id", "hook", "hookHi", "quote"] as const)
		expect(new Set(ideas.map((i) => i[field].trim().toLowerCase())).size).toBe(
			930,
		);
});
