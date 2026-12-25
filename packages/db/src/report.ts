import { editorialCopy } from "./editorial";
import { loadCatalog } from "./prepared";

const records = await loadCatalog();
const rows = records.map((r) => {
	const length = (field: "hook" | "hookHi") =>
		r.ideas.reduce(
			(sum, i) =>
				sum + Array.from(editorialCopy(i.id)?.[field] ?? i[field]).length,
			0,
		);
	return {
		genre: r.genre,
		title: r.title,
		depth: r.depth,
		blocks: r.blocks.length,
		ideas: r.ideas.length,
		en: length("hook"),
		hi: length("hookHi"),
	};
});
console.table(rows);
const en = rows.reduce((sum, r) => sum + r.en, 0);
const hi = rows.reduce((sum, r) => sum + r.hi, 0);
const ideas = rows.reduce((sum, r) => sum + r.ideas, 0);
console.log({
	editions: rows.length,
	ideas,
	variants: ideas * 2,
	en,
	hi,
	characters: en + hi,
});
