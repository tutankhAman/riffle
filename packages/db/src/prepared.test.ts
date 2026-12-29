import { expect, test } from "bun:test";
import edits from "../../../.catalog-cache/editorial.json" with {
	type: "json",
};
import { editorialCopy } from "./editorial";
import { loadCatalog } from "./prepared";

test("each genre supplies six complete public-domain books with distinct bilingual ideas", async () => {
	const rows = await loadCatalog();
	expect(rows).toHaveLength(48);
	expect(new Set(rows.map((r) => r.bookId)).size).toBe(rows.length);
	const genres = new Set(rows.map((r) => r.genre));
	expect(genres.size).toBe(8);
	for (const genre of genres)
		expect(rows.filter((r) => r.genre === genre)).toHaveLength(6);
	for (const row of rows) {
		expect(row.author).not.toBe("Riffle");
		expect(row.depth).toBe("complete");
		expect(row.ideas.length).toBeGreaterThan(0);
		expect(row.blocks.length).toBeGreaterThan(100);
		expect(row.provenance).toContain("https://www.gutenberg.org/");
		expect(row.rights.narrate).toBe(true);
		const positions = row.ideas.map((idea) => idea.block);
		expect(positions).toEqual([...positions].sort((a, b) => a - b));
	}
	const ideas = rows.flatMap((r) =>
		r.ideas.map((idea) => ({ ...idea, ...editorialCopy(idea.id) })),
	);
	for (const field of [
		"id",
		"hook",
		"hookHi",
		"quote",
		"prompt",
		"reveal",
	] as const)
		expect(new Set(ideas.map((i) => i[field].trim().toLowerCase())).size).toBe(
			ideas.length,
		);
});

test("editorial edits are paired, scoped to live cards and cover every excerpt", async () => {
	const rows = await loadCatalog();
	const remaining = new Set(Object.keys(edits));
	const allowed = new Set(["hook", "hookHi", "prompt", "answer", "reveal"]);
	for (const row of rows) {
		for (const idea of row.ideas) {
			const edit = editorialCopy(idea.id);
			if (!edit?.hook || !edit.hookHi)
				throw Error("Missing excerpt for " + idea.id);
			remaining.delete(idea.id);
			expect(Boolean(edit.hook)).toBe(Boolean(edit.hookHi));
			if (edit.hookHi) expect(edit.hookHi).toMatch(/\p{Script=Devanagari}/u);
			for (const [field, text] of Object.entries(edit)) {
				expect(allowed.has(field)).toBe(true);
				expect(text).toMatch(/\S/);
			}
		}
	}
	expect([...remaining]).toEqual([]);
});
