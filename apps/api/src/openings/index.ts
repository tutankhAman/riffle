import { editorialCopy } from "@riffle/db/editorial";
import classics from "./classics.json" with { type: "json" };

// English editorial copy follows the edition's source order, never the feed rank.
const setups = new Map<string, string>();
for (const [edition, lines] of Object.entries(classics)) {
	for (const [index, line] of lines.entries()) {
		const id = edition + "-" + (index + 1);
		if (setups.has(id)) throw Error("Duplicate opening for " + id);
		setups.set(id, line);
	}
}

export function withSetup<T extends { id: string }>(
	row: T,
): T & { setup?: string } {
	const setup = setups.get(row.id);
	return setup ? { ...row, ...editorialCopy(row.id), setup } : row;
}
