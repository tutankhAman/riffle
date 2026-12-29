import { expect, test } from "bun:test";
import { type Entry, empty } from "./library";
import { type Candidate, interest, type Profile, rankPage } from "./ranking";

const now = 1800000000000;
const inactive: Profile = {
	genres: ["Fiction"],
	likes: [],
	preferred: [],
	avoided: [],
};
function book(book: string, genre: string, author = book): Candidate[] {
	return Array.from({ length: 120 }, (_, i) => ({
		book,
		genre,
		author,
		topic: book,
		id: book + "-" + i,
	}));
}
const catalog = [
	...book("favorite", "Fiction", "A"),
	...book("neighbor", "Fiction", "B"),
	...book("more", "Fiction", "C"),
	...book("related", "Romance", "A"),
	...book("strange", "Mystery and thriller"),
];
function history(at: number): Entry {
	return {
		at,
		last: "favorite-0",
		finished: { "favorite-0": at },
		seen: ["favorite-0:1"],
		days: { a: 500, b: 500 },
		attempts: {},
		completed: null,
		skips: 0,
	};
}
test("twenty rolling pages carry fractional allocations across boundaries", () => {
	const pools = ["active", "preferred", "related", "explore", "recall"];
	const titles = ["liked", "chosen", "sibling", "other", "memory"];
	const rows = titles.flatMap((title, i) => [
		...book(
			title,
			["Science", "Fiction", "Money", "Romance", "Test"][i]!,
			i === 0 || i === 2 ? "same" : title,
		),
		...book(
			title + "2",
			["Science", "Fiction", "Money", "Romance", "Test"][i]!,
			i === 0 || i === 2 ? "same" : title + "2",
		),
	]);
	const data = empty();
	for (const title of ["memory", "memory2"]) {
		const at = now - 86400000;
		data.history[title] = {
			...history(at),
			last: title + "-0",
			finished: Object.fromEntries(book(title, "Test").map((r) => [r.id, at])),
		};
	}
	let balance: Record<string, number> = {};
	const delivered: string[] = [];
	const counts: Record<string, number> = {};
	for (let i = 0; i < 20; i++) {
		const page = rankPage(
			rows,
			{ ...inactive, likes: ["liked", "liked2"], data },
			now,
			delivered,
			balance,
		);
		balance = page.balance;
		for (const choice of page.picks) {
			delivered.push(choice.id);
			counts[choice.pool] = (counts[choice.pool] ?? 0) + 1;
		}
	}
	expect(new Set(delivered).size).toBe(300);
	expect(pools.map((key) => counts[key])).toEqual([150, 75, 30, 30, 15]);
});
test("likes stay strong, implicit actions decay and losing a like reverses it", () => {
	const entry = history(now);
	expect(interest(entry, true, now) - interest(entry, false, now)).toBe(10);
	expect(interest(entry, false, now)).toBeGreaterThan(
		interest(entry, false, now + 86400000 * 28),
	);
	expect(interest({ ...entry, skips: 8 }, false, now)).toBeLessThan(0);
});
test("a favorite gains unread slots while repeated skips suppress a book", () => {
	const data = empty();
	data.history.favorite = history(now);
	const count = (profile: Profile) =>
		rankPage(catalog, profile, now).picks.filter((p) =>
			p.id.startsWith("favorite-"),
		).length;
	expect(count({ ...inactive, data })).toBeGreaterThan(count(inactive));
	expect(count({ ...inactive, likes: ["favorite"] })).toBeGreaterThan(
		count(inactive),
	);
	expect(count({ ...inactive, avoided: ["favorite"] })).toBe(0);
	expect(
		rankPage(catalog, { ...inactive, data }, now).picks.some(
			(p) => p.id === "favorite-0",
		),
	).toBe(false);
});
test("cold starts stay diverse, active depletion redistributes and duplicates never reappear", () => {
	const { picks } = rankPage(catalog, { ...inactive, genres: [] }, now);
	expect(new Set(picks.map((p) => p.id.split("-")[0])).size).toBe(5);
	const small = catalog.slice(0, 3);
	const page = rankPage(
		[...small, ...small],
		{ ...inactive, likes: ["missing"] },
		now,
		[small[0]!.id],
	);
	expect(new Set(page.picks.map((p) => p.id)).size).toBe(2);
	expect(page.picks.length).toBe(2);
});

test("broad interests share the first two pages even when the catalog is alphabetized", () => {
	const rows = Array.from({ length: 24 }, (_, i) =>
		book("b" + i, "Fiction").slice(0, 3),
	).flat();
	const first = rankPage(rows, inactive, now);
	const next = rankPage(
		rows,
		inactive,
		now,
		first.picks.map((row) => row.id),
		first.balance,
	);
	expect(
		new Set([...first.picks, ...next.picks].map((p) => p.id.split("-")[0]))
			.size,
	).toBe(24);
});
test("new reader proportions carry over page boundaries with a related topic", () => {
	const rows = [
		...book("one", "Fiction"),
		...book("two", "Fiction"),
		...book("three", "Money"),
		...book("four", "Nature"),
	];
	const data = empty();

	// One liked sample in fiction connects to a title in Money via its topic.
	data.taste.samples = ["one-0"];
	for (const row of rows) if (row.book === "three") row.topic = "one";
	const delivered: string[] = [];
	let balance: Record<string, number> = {};
	const counts = { active: 0, preferred: 0, related: 0, explore: 0, recall: 0 };
	for (let page = 0; page < 10; page++) {
		const result = rankPage(
			rows,
			{ ...inactive, data },
			now,
			delivered,
			balance,
		);
		for (const pick of result.picks) {
			delivered.push(pick.id);
			counts[pick.pool]++;
		}
		balance = result.balance;
	}
	expect(counts).toEqual({
		active: 0,
		preferred: 120,
		related: 15,
		explore: 15,
		recall: 0,
	});
});
test("recall waits for exploration, respects skip, and prioritizes unread text", () => {
	const data = empty();
	data.history.favorite = history(now);
	const get = (time: number) =>
		rankPage(catalog, { ...inactive, data }, time).picks.filter(
			(p) => p.pool === "recall",
		);
	expect(get(now + 29999)).toHaveLength(0);
	expect(get(now + 30000)).toEqual([{ id: "favorite-0", pool: "recall" }]);
	data.history.favorite.attempts["favorite-0"] = {
		outcome: "skip",
		delay: 30000,
	};
	expect(get(now + 60000)).toHaveLength(0);
});

test("one active book wins its first unread slot and related alternatives dilute repeat skips", () => {
	const data = empty();
	data.history.favorite = {
		...history(now),
		seen: [],
		days: {},
		finished: {},
		skips: 6,
	};
	const rows = catalog.map((c) =>
		c.book === "neighbor" ? { ...c, topic: "favorite" } : c,
	);
	const related = (state: typeof data) =>
		rankPage(rows, { ...inactive, data: state }, now).picks.filter((c) =>
			c.id.startsWith("neighbor-"),
		).length;
	expect(related(data)).toBeLessThan(related(empty()));
	const first = rankPage(rows, { ...inactive, likes: ["favorite"] }, now)
		.picks[0];
	expect(first?.id).toBe("favorite-0");
});

test("each listen and completed preview decays from its own timestamp", () => {
	const fortnight = 14 * 86400000;
	const base = { ...history(now), seen: [], finished: {}, days: {} };
	const listened = {
		...base,
		listened: { "favorite-1": now, "favorite-2": now - fortnight },
	};
	const previews = {
		...base,
		previews: { "favorite-1": now - 2 * fortnight, "favorite-3": now },
	};
	expect(interest(base, false, now)).toBe(0);
	expect(interest(listened, false, now)).toBe(3 + 1.5);
	expect(interest(previews, false, now)).toBe(0.5 + 2);
	const both = { ...listened, previews: previews.previews };
	expect(interest(both, false, now)).toBe(7);
	expect(
		interest({ ...both, at: now + fortnight }, true, now + fortnight),
	).toBe(13.5);
});

test("listens and previews surface unopened siblings without granting source coverage or recall", () => {
	const data = empty();
	const entry = {
		...history(now),
		seen: [],
		finished: {},
		days: {},
		listened: { "favorite-1": now },
		previews: { "favorite-2": now },
	};
	data.history.favorite = entry;
	const before = structuredClone(entry);
	const { picks } = rankPage(catalog, { ...inactive, data }, now + 60000);
	expect(picks[0]).toEqual({ id: "favorite-3", pool: "active" });
	expect(
		picks.some((p) =>
			["favorite-0", "favorite-1", "favorite-2"].includes(p.id),
		),
	).toBe(false);
	expect(picks.some((p) => p.pool === "recall")).toBe(false);
	expect(entry).toEqual(before);
});

test("one genre with three books rotates a favorite across page boundaries", () => {
	const rows = catalog.filter((row) => row.genre === "Fiction");
	const profile = { ...inactive, likes: ["favorite"] };
	const delivered: string[] = [];
	let balance: Record<string, number> = {};
	for (let i = 0; i < 4; i++) {
		const page = rankPage(rows, profile, now, delivered, balance);
		balance = page.balance;
		delivered.push(...page.picks.map((p) => p.id));
	}
	const titles = delivered.map((id) => id.split("-")[0]);
	expect(new Set(delivered).size).toBe(60);
	expect(titles[0]).toBe("favorite");
	for (let i = 1; i < titles.length; i++) {
		expect(titles[i]).not.toBe(titles[i - 1]);
	}
	expect(titles.filter((title) => title === "favorite")).toHaveLength(30);
	expect(new Set(titles.slice(0, 5)).size).toBe(3);
});

test("a lone preferred title borrows alternatives, then finishes without looping", () => {
	const rows = [
		...book("only", "Fiction").slice(0, 6),
		...book("other", "Science").slice(0, 2),
	];
	const page = rankPage(rows, inactive, now);
	const ids = page.picks.map((pick) => pick.id);
	expect(ids).toEqual([
		"only-0",
		"other-0",
		"only-1",
		"other-1",
		"only-2",
		"only-3",
		"only-4",
		"only-5",
	]);
	expect(rankPage(rows, inactive, now, ids, page.balance).picks).toEqual([]);
});

test("a new reader choosing one of two three-book genres gets variety and exploration", () => {
	const rows = ["a", "b", "c", "d", "e", "f"].flatMap((title, i) =>
		book(title, i < 3 ? "Fiction" : "Science"),
	);
	const { picks } = rankPage(rows, inactive, now);
	const preferred = picks.filter((pick) => pick.pool === "preferred");
	expect(preferred.length).toBeGreaterThan(10);
	expect(preferred.length).toBeLessThan(15);
	expect(new Set(preferred.map((pick) => pick.id[0])).size).toBe(3);
});

test("rotation doesn't promote an avoided book over fresh ideas", () => {
	const rows = [...book("a", "Fiction").slice(0, 3), ...book("b", "Fiction")];
	const { picks } = rankPage(rows, { ...inactive, avoided: ["b"] }, now);
	expect(picks.slice(0, 3).map((p) => p.id)).toEqual(["a-0", "a-1", "a-2"]);
});

test("a new feed explores unread books before resurfacing previous visits", () => {
	const rows = [
		...book("a", "Fiction").slice(0, 2),
		...book("b", "Science").slice(0, 2),
	];
	const profile = { ...inactive, recent: ["a-0", "a-1"] };
	expect(rankPage(rows, profile, now).picks.map((p) => p.id)).toEqual([
		"b-0",
		"b-1",
		"a-0",
		"a-1",
	]);
});

test("a high interest book cannot monopolize the first page when two other favorites exist", () => {
	const data = empty();
	data.history.favorite = {
		...history(now),
		previews: Object.fromEntries(
			Array.from({ length: 40 }, (_, i) => ["favorite-" + i, now]),
		),
	};
	const { picks } = rankPage(
		catalog.slice(0, 360),
		{ ...inactive, data, likes: ["neighbor", "more"] },
		now,
	);
	expect(
		picks.filter((p) => p.id.startsWith("favorite-")).length,
	).toBeLessThanOrEqual(6);
});

test("when a favorite ends, a reviewed connection leads discovery across genres", () => {
	const source = "the-art-of-money-getting-v1-1";
	const target = "how-to-live-on-24-hours-a-day-v1-3";
	const rows = [
		...book("unrelated", "Fiction").slice(0, 4),
		{ ...book("money", "Business")[0]!, id: source },
		{ ...book("time", "Personal growth")[0]!, id: target },
	];
	const { picks } = rankPage(
		rows,
		{ ...inactive, genres: ["Business"], likes: ["money"] },
		now,
		[source],
	);
	expect(picks[0]).toEqual({ id: target, pool: "related" });
	expect(new Set(picks.map((p) => p.id)).size).toBe(5);
});

test("a title queue can skip a repeated topic and retains source order on ties", () => {
	const [a, b, c] = book("title", "Fiction");
	const previous = { ...book("prior", "Fiction")[0]!, topic: "title" };
	const rows = [previous, a!, { ...b!, topic: "different" }, c!];
	expect(
		rankPage(rows, inactive, now, [previous.id]).picks.map((p) => p.id),
	).toEqual([b!.id, a!.id, c!.id]);
});
