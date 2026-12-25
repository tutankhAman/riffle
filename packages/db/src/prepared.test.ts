import { expect, test } from "bun:test";
import { loadCatalog } from "./prepared";

test("only the seven complete public-domain books supply bilingual discovery ideas", async () => {
	const rows = await loadCatalog();
	expect(rows).toHaveLength(7);
	expect(new Set(rows.map((r) => r.bookId)).size).toBe(7);
	for (const row of rows) {
		expect(row.author).not.toBe("Riffle");
		expect(row.depth).toBe("complete");
		expect(row.ideas).toHaveLength(30);
		expect(row.blocks.length).toBeGreaterThan(100);
		expect(row.provenance).toContain("https://www.gutenberg.org/");
		expect(row.rights.narrate).toBe(true);
	}
	const ideas = rows.flatMap((r) => r.ideas);
	for (const field of ["id", "hook", "hookHi", "quote"] as const)
		expect(new Set(ideas.map((i) => i[field].trim().toLowerCase())).size).toBe(
			210,
		);
});
