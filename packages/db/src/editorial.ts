import type { Edition } from "@riffle/core/edition";
import revisions from "../../../catalog/editorial.json" with { type: "json" };

type Idea = Edition["ideas"][number];
type Revision = Partial<
	Pick<Idea, "hook" | "hookHi" | "reveal" | "prompt" | "answer">
>;

// These reader-facing edits never change the source, card ID or publication status.
const edits = new Map<string, Revision>(Object.entries(revisions));

export function editorialCopy(id: string) {
	return edits.get(id);
}
