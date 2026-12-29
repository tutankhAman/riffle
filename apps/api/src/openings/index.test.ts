import { expect, test } from "bun:test";
import { loadCatalog } from "@riffle/db/prepared";
import positions from "../../../../.catalog-cache/continuations.json" with {
	type: "json",
};
import { continuation, continuationPosition } from "./continuation";
import { withSetup } from "./index";

test("each seeded idea has its own opening in source order", async () => {
	const root = import.meta.dir + "/../../../../.catalog-cache";
	const originals = new Map<string, string[]>();
	for (const path of new Bun.Glob("*.json").scanSync(import.meta.dir)) {
		const book = (await Bun.file(
			import.meta.dir + "/" + path,
		).json()) as Record<string, string[]>;
		for (const [edition, lines] of Object.entries(book)) {
			expect(lines.length).toBeGreaterThan(0);
			originals.set(edition, lines);
		}
	}
	const total = [...originals.values()].reduce(
		(sum, lines) => sum + lines.length,
		0,
	);
	const ids = new Set<string>();
	const setups = new Set<string>();
	for (const path of new Bun.Glob("*/*/edition.json").scanSync(root)) {
		const edition = (await Bun.file(root + "/" + path).json()) as {
			id: string;
			ideas: { id: string }[];
		};
		expect(originals.get(edition.id)).toHaveLength(edition.ideas.length);
		for (const [i, idea] of edition.ideas.entries()) {
			expect(idea.id).toBe(edition.id + "-" + (i + 1));
			const { setup } = withSetup(idea);
			if (!setup?.trim()) throw Error("Missing opening for " + idea.id);
			expect(originals.get(edition.id)?.[i]).toBe(setup);
			ids.add(idea.id);
			setups.add(setup.trim());
		}
	}
	expect(ids.size).toBe(total);
	expect(setups.size).toBe(total);
});

test("a new edition never inherits an older edition’s opening", () => {
	const card = { id: "pride-and-prejudice-v2-1", hook: "New hook?" };
	expect(withSetup(card)).toEqual(card);
});

test("every hook ends exactly where its English continuation begins", async () => {
	const remaining = new Set(Object.keys(positions));
	let within = 0;
	let between = 0;
	for (const edition of await loadCatalog()) {
		const blocks = edition.blocks.map((row) => row.text);
		for (const idea of edition.ideas) {
			const { id, setup, hook } = withSetup(idea);
			expect(remaining.delete(id)).toBe(true);
			const point = continuationPosition(id);
			if (!point) throw Error(id);
			const { block, offset } = point;
			if (offset) within++;
			else between++;
			const lines = blocks.slice(block, block + 6);
			const reading = continuation(id, lines);
			if (!reading) throw Error(id);
			const excerpt = setup + " " + hook;
			const prefix = [
				...blocks.slice(Math.max(0, block - 2), block),
				lines[0]!.slice(0, offset),
			].join(" ");
			expect(prefix.endsWith(excerpt + " ")).toBe(true);
			expect(reading.paragraphs[0]).toBe(lines[0]!.slice(offset));
			expect(reading.paragraphs[0]).toMatch(/^\S/);
			expect(reading.paragraphs.slice(1)).toEqual(
				lines.slice(1, reading.paragraphs.length),
			);
			expect(reading.next).toBe(
				block + reading.paragraphs.length < blocks.length
					? block + reading.paragraphs.length
					: null,
			);
		}
	}
	expect(remaining.size).toBe(0);
	expect(within).toBeGreaterThan(0);
	expect(between).toBeGreaterThan(0);
});
