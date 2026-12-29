import { z } from "zod";
import { expect, test } from "bun:test";
import { createCatalog, makePrepared } from "./fixtures/catalog";
import { attempt } from "./librarySchema";
import {
	clearHistory,
	empty,
	lastReadAt,
	metrics,
	rank,
	record,
	summary,
} from "./library";

test("an incorrect recall attempt stays readable on older clients", () => {
	const stored = attempt.parse({
		outcome: "incorrect",
		delay: 35000,
		answer: "private",
	});
	expect(stored).toEqual({ outcome: "partial", incorrect: true, delay: 35000 });
	expect(attempt.parse(stored)).toEqual(stored);
	const legacy = z.object({
		outcome: z.enum(["skip", "uncertain", "partial", "success"]),
		delay: z.number().nonnegative(),
	});
	expect(legacy.parse(stored)).toEqual({ outcome: "partial", delay: 35000 });
});

const catalog = createCatalog();
function story(id: string) {
	const item = catalog.book(id);
	if (!item) throw new Error("Unknown fixture");
	return item;
}
const bell = story("bell");
test("a skip only discovers, no prefetch is counted and reset preserves explicit lists", () => {
	const data = empty();
	expect(summary(data, [], new Date())).toEqual({ ms: 0, streak: 0, dna: [] });
	data.likes.push("ledger");
	data.saved.push("bell");
	const skipped = record(data, bell, { kind: "skip" }, 1000);
	expect(Object.keys(skipped.history)).toEqual(["ledger"]);
	expect(metrics(bell, skipped.history.ledger).units).toBe(0);
	const other = record(skipped, story("tide"), { kind: "visit" }, 1100);
	const cleared = clearHistory(other, "ledger");
	expect(Object.keys(cleared.history)).toEqual(["tide"]);
	expect(clearHistory(cleared)).toEqual(data);
});
test("partial and retold texts never yield a whole-book percentage", () => {
	for (const item of [story("tide"), story("crow")]) {
		const data = record(
			empty(),
			item,
			{ kind: "exposure", ms: 1200, blocks: [0, 1, 2], context: true },
			1400,
		);
		const result = metrics(item, data.history[item.bookId]);
		expect(result.sourcePercent).toBeNull();
		expect(result.ideasPercent).toBe(100);
		if (item.id === "crow") expect(result.units).toBe(0);
	}
});
test("source dwell splits across genres without multiplying reading time", () => {
	const now = new Date();
	const data = record(
		empty(),
		bell,
		{ kind: "exposure", ms: 1200, blocks: [0], context: false },
		now.getTime(),
	);
	const result = summary(data, [bell], now);
	expect(result.ms).toBe(1200);
	expect(result.streak).toBe(1);
	expect(result.dna.map((row) => row.percent)).toEqual([50, 50]);
	expect(metrics(bell, data.history.ledger).count).toBe(0);
});
test("genres and calibration reorder without liking a book", () => {
	const data = empty();
	data.taste.genres.push("Psychology");
	expect(rank(catalog.feed(), data.taste, [])[0]?.bookId).toBe("power");
	data.taste.samples.push("bell");
	expect(rank(catalog.feed(), data.taste, [])[0]?.id).toBe("bell");
	expect(data.likes).toEqual([]);
});

test("two ideas citing the same block cannot finish a book without the other source", () => {
	const base = makePrepared({
		id: "one",
		bookId: "sample",
		editionId: "sample-v1",
		title: "Book",
		author: "Writer",
		genre: "fiction",
		cover: "/cover.svg",
		access: "complete",
		chapter: "Start",
		number: 1,
		blockCount: 1,
		bookSize: 3,
		weight: 10,
		totalWeight: 20,
	});
	const first = { ...base, sourceOrdinal: 0 };
	const repeated = { ...first, id: "another", number: 2 };
	const last = { ...base, id: "last", number: 3, sourceOrdinal: 1 };
	const chapters = [first, repeated, last];
	const exposure = {
		kind: "exposure" as const,
		ms: 1000,
		blocks: [0],
		context: true,
	};
	const read = (
		data: ReturnType<typeof empty>,
		story: typeof first,
		at: number,
	) => record(data, story, exposure, at, chapters);
	const once = read(empty(), repeated, 1);
	expect(metrics(first, once.history.sample, chapters).units).toBe(10);
	const both = read(once, first, 2);
	expect(metrics(first, both.history.sample, chapters)).toMatchObject({
		count: 2,
		ideasPercent: 66,
		units: 10,
		sourcePercent: 50,
		read: 1,
		available: 2,
	});
	expect(both.history.sample?.completed).toBeNull();
	const volume = record(
		both,
		first,
		{
			...exposure,
			blocks: [],
			context: false,
			volume: {
				position: 1,
				read: [
					[0, 10],
					[1, 10],
				],
			},
		},
		3,
		chapters,
	);
	expect(metrics(first, volume.history.sample, chapters)).toMatchObject({
		count: 2,
		units: 20,
		sourcePercent: 100,
	});
	expect(volume.history.sample?.completed).toBe(3);
	const all = read(both, last, 3);
	expect(metrics(first, all.history.sample, chapters)).toMatchObject({
		count: 3,
		sourcePercent: 100,
		read: 2,
	});
	expect(all.history.sample?.completed).toBe(3);
});

test("first listen and completed preview never count as reading or refresh on replay", () => {
	const heard = record(empty(), bell, { kind: "listen" }, 100);
	const viewed = record(heard, bell, { kind: "complete" }, 200);
	const later = record(viewed, story("mirror"), { kind: "visit" }, 300);
	for (const kind of ["listen", "complete"] as const)
		expect(record(later, bell, { kind }, 400)).toBe(later);
	expect(heard.history.ledger?.previews).toBeUndefined();
	expect(later.history.ledger).toMatchObject({
		listened: { bell: 100 },
		previews: { bell: 200 },
		finished: {},
		seen: [],
		completed: null,
		days: {},
	});
	expect(metrics(bell, later.history.ledger).units).toBe(0);
	expect(summary(later, [bell], new Date())).toEqual({
		ms: 0,
		streak: 0,
		dna: [],
	});
	expect(clearHistory(later, "ledger")).toEqual(empty());
});

test("discovery and out-of-order activity do not move a book ahead of its latest read", () => {
	const exposure = {
		kind: "exposure",
		ms: 1200,
		blocks: [0],
		context: false,
	} as const;
	const read = record(empty(), bell, { ...exposure, blocks: [0] }, 300);
	const visit = record(read, bell, { kind: "visit" }, 500);
	const skipped = record(visit, bell, { kind: "skip" }, 600);
	const delayed = record(skipped, bell, { ...exposure, blocks: [1] }, 200);
	expect(lastReadAt(delayed.history.ledger)).toBe(300);
	for (const kind of ["visit", "skip"] as const) {
		expect(
			lastReadAt(record(empty(), bell, { kind }, 600).history.ledger),
		).toBe(0);
	}
});

test("visits retain earlier cards independently of reading credit", () => {
	const one = story("capone");
	const two = catalog
		.feed()
		.find((s) => s.bookId === one.bookId && s.id !== one.id)!;
	const first = record(empty(), one, { kind: "visit" }, 1);
	const next = record(first, two, { kind: "visit" }, 2);
	expect(next.history[one.bookId]?.visits).toEqual({
		[one.id]: 1,
		[two.id]: 2,
	});
	expect(next.history[one.bookId]?.seen).toEqual([]);
});
