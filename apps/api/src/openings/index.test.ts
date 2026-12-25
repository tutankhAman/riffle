import { expect, test } from "bun:test";
import { withSetup } from "./index";

test("each of the 720 seeded ideas has its own opening in source order", async () => {
	const root = import.meta.dir + "/../../../../catalog";
	const originals = new Map<string, string[]>();
	for (const path of new Bun.Glob("*.json").scanSync(import.meta.dir)) {
		const book = (await Bun.file(
			import.meta.dir + "/" + path,
		).json()) as Record<string, string[]>;
		for (const [edition, lines] of Object.entries(book)) {
			expect(lines).toHaveLength(30);
			originals.set(edition, lines);
		}
	}
	expect(originals.size).toBe(24);
	const ids = new Set<string>();
	const setups = new Set<string>();
	for (const path of new Bun.Glob("*/*/edition.json").scanSync(root)) {
		const edition = (await Bun.file(root + "/" + path).json()) as {
			id: string;
			ideas: { id: string }[];
		};
		expect(edition.ideas).toHaveLength(30);
		for (const [i, idea] of edition.ideas.entries()) {
			expect(idea.id).toBe(edition.id + "-" + (i + 1));
			const { setup } = withSetup(idea);
			if (!setup?.trim()) throw Error("Missing opening for " + idea.id);
			expect(originals.get(edition.id)?.[i]).toBe(setup);
			ids.add(idea.id);
			setups.add(setup.trim());
		}
	}
	expect(ids.size).toBe(720);
	expect(setups.size).toBe(720);
});

test("a new edition never inherits an older edition’s opening", () => {
	const card = { id: "a-chair-for-the-crossing-v2-1", hook: "New hook?" };
	expect(withSetup(card)).toEqual(card);
});
