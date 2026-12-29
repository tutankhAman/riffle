import classics from "../../../apps/api/src/openings/classics.json" with {
	type: "json",
};
import type { Edition } from "@riffle/core/edition";
import revisions from "../../../.catalog-cache/editorial.json" with {
	type: "json",
};

type Idea = Edition["ideas"][number];
type Revision = Partial<
	Pick<Idea, "hook" | "hookHi" | "reveal" | "prompt" | "answer">
>;

// These reader-facing edits never change the source, card ID or publication status.
const edits = new Map<string, Revision>(Object.entries(revisions));

export function editorialCopy(id: string) {
	return edits.get(id);
}

// English editorial copy follows the edition's source order, never the feed rank.
const setups = new Map<string, string>();
for (const [edition, lines] of Object.entries(classics)) {
	for (const [index, line] of lines.entries()) {
		const id = edition + "-" + (index + 1);
		if (setups.has(id)) throw Error("Duplicate opening for " + id);
		setups.set(id, line);
	}
}

export function opening(id: string) {
	return setups.get(id);
}
