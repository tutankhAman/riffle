import { expect, test } from "bun:test";
import { makePrepared } from "./fixtures/catalog";
import { dayKey, empty, type Entry } from "./library";
import { reasons, related, selectedStep, weekly, weekOf } from "./weekly";
import links from "../../../.catalog-cache/related.json" with { type: "json" };

function card(id: string) {
	const editionId = id.slice(0, id.lastIndexOf("-"));
	return makePrepared({
		id,
		bookId: editionId.replace(/-v\d+$/, ""),
		editionId,
		title: "Title",
		author: "Author",
		genre: "Fiction",
		cover: "cover",
		access: "complete",
		chapter: "Chapter",
		number: 1,
		blockCount: 1,
		bookSize: 1,
		weight: 1,
		totalWeight: 1,
	});
}
const source = card("pride-and-prejudice-v1-1");
const another = card("pride-and-prejudice-v1-2");
const other = card("persuasion-v1-2");
const today = new Date(2026, 2, 10, 12);
const now = today.getTime();
function entry(id: string): Entry {
	return {
		at: now - 60000,
		last: id,
		seen: [id + ":1"],
		skips: 0,
		days: {},
		finished: {},
		completed: null,
		attempts: {},
	};
}

test("seven calendar dates count shared days once and each book’s time once across cards", () => {
	const data = empty();
	const a = entry(source.id),
		b = entry(other.id);
	data.history[source.bookId] = a;
	data.history[other.bookId] = b;
	const date = new Date(today);
	for (let i = 0; i < 8; i++) {
		a.days[dayKey(date)] = 60000;
		b.days[dayKey(date)] = 30000;
		date.setDate(date.getDate() - 1);
	}
	a.days["2026-3-11"] = 500;
	expect(weekly(data, [source, another, other], today)).toMatchObject({
		ms: 7 * 90000,
		active: 7,
	});
	expect(weekOf(today)).toBe("2026-3-9");
	expect(weekOf(new Date(2027, 0, 3))).toBe("2026-12-28");
	expect(weekly(empty(), [source], today)).toEqual({
		ms: 0,
		active: 0,
		steps: [],
	});
});
test("a due question takes priority on the exact boundary, followed by a valid bookmark then a related passage", () => {
	const data = empty();
	const a = entry(source.id);
	data.history[source.bookId] = a;
	const next = () => weekly(data, [source, other], today).steps[0];
	a.finished[source.id] = now - 29999;
	expect(next()?.kind).toBe("resume");
	a.finished[source.id] = now - 30000;
	expect(next()?.kind).toBe("review");
	a.attempts[source.id] = { outcome: "skip", delay: 30000 };
	expect(next()?.kind).toBe("resume");
	a.volume = { edition: "outdated", at: now, position: 0, weights: {} };
	expect(next()).toMatchObject({ kind: "related", story: other });
	a.completed = now;
	const b = entry(other.id);
	b.finished[other.id] = now;
	b.completed = now;
	data.history[other.bookId] = b;
	expect(next()).toBeUndefined();
});
test("a remote recommendation never changes priority, resurrects a stale option, or supplies arbitrary text", () => {
	const data = empty(),
		a = entry(source.id);
	data.history[source.bookId] = a;
	a.finished[source.id] = now - 30000;
	a.finished[another.id] = now - 30001;
	const { steps } = weekly(data, [source, another, source, other], today);
	expect(steps.map((s) => s.story.id)).toEqual([another.id, source.id]);
	const valid = {
		idea: source.id,
		kind: "review" as const,
		reason: reasons.review[1],
	};
	expect(selectedStep(steps, valid)).toBe(steps[1]);
	expect(
		selectedStep(steps, { ...valid, reason: "Try this unrelated link." }),
	).toBeUndefined();
	expect(
		selectedStep(steps, {
			...valid,
			kind: "resume",
			reason: reasons.resume[0],
		}),
	).toBeUndefined();
	expect(selectedStep(steps, { ...valid, idea: other.id })).toBeUndefined();
});
test("every curated connection links different books and disappears if the destination is unavailable", () => {
	for (const [id, [next, reason]] of Object.entries(links)) {
		const from = card(id),
			to = card(next!);
		expect(from.bookId).not.toBe(to.bookId);
		expect(related(from, [from, to])).toEqual({ story: to, reason: reason! });
		expect(related(from, [from])).toBeUndefined();
		expect(related(from, [from, { ...to, access: "excerpt" }])).toBeUndefined();
	}
});
