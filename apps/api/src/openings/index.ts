import classics from "./classics.json" with { type: "json" };
import business from "./business-romance.json" with { type: "json" };
import fiction from "./fiction-mystery.json" with { type: "json" };
import mind from "./mind.json" with { type: "json" };
import science from "./science-growth.json" with { type: "json" };

// English editorial copy follows the edition's source order, never the feed rank.
const setups = new Map<string, string>();
for (const collection of [business, fiction, mind, science, classics]) {
	for (const [edition, lines] of Object.entries(collection)) {
		for (const [index, line] of lines.entries()) {
			const id = edition + "-" + (index + 1);
			if (setups.has(id)) throw Error("Duplicate opening for " + id);
			setups.set(id, line);
		}
	}
}

export function withSetup<T extends { id: string }>(
	row: T,
): T & { setup?: string } {
	const setup = setups.get(row.id);
	return setup ? { ...row, setup } : row;
}
