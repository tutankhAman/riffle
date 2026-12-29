import { expect, test } from "bun:test";
import { makePrepared } from "@riffle/core/catalog";
import { empty, dayKey, type Entry } from "@riffle/core/library";
import { reasons } from "@riffle/core/weekly";
import { readingPlan, readingReason } from "./plan";

function story(bookId: string, number = 1) {
	const editionId = bookId + "-v1";
	return makePrepared({
		bookId,
		editionId,
		number,
		id: editionId + "-" + number,
		title: bookId,
		author: "Author",
		genre: "romance",
		cover: "",
		access: "complete",
		chapter: "One",
		blockCount: 1,
		bookSize: 1,
		weight: 1200,
		totalWeight: 2400,
	});
}
const first = story("pride-and-prejudice"),
	next = story("persuasion", 2),
	third = story("jane-eyre");
const catalog = [first, next, third];
const today = new Date(2026, 11, 30, 12);
function entry(): Entry {
	return {
		last: first.id,
		at: +today - 60000,
		skips: 0,
		seen: [first.id + ":1"],
		days: { "2026-12-28": 500 },
		finished: { [first.id]: +today - 30000 },
		attempts: {},
		completed: null,
	};
}
test("local days cross year and DST boundaries without duplicating books", () => {
	const data = empty();
	data.saved.push(third.id);
	const { days, current } = readingPlan(
		data,
		[...catalog, story("jane-eyre", 2)],
		today,
	);
	expect(days.map((d) => dayKey(d.date))).toEqual([
		"2026-12-28",
		"2026-12-29",
		"2026-12-30",
		"2026-12-31",
		"2027-1-1",
		"2027-1-2",
		"2027-1-3",
	]);
	expect(current).toBe(2);
	expect(days[2]?.reading?.story.id).toBe(third.id);
	expect(days.filter((d) => d.reading)).toHaveLength(3);
	expect(days[0]?.reading).toBeUndefined();
	expect(
		readingPlan(data, [], new Date(2026, 2, 8)).days.map((d) =>
			d.date.getDate(),
		),
	).toEqual([2, 3, 4, 5, 6, 7, 8]);
});
test("activity, review, linked passage and bookmark stay independent", () => {
	const data = empty();
	const a = entry();
	data.history[first.bookId] = a;
	const plan = readingPlan(data, catalog, today);
	expect(plan.days[0]?.history[0]?.ms).toBe(500);
	expect(plan.days[2]?.review).toBe(first);
	expect(plan.days[2]?.reading?.kind).toBe("resume");
	expect(plan.connection?.story).toBe(next);
	a.completed = +today;
	a.attempts[first.id] = { outcome: "skip", delay: 30000 };
	const refreshed = readingPlan(data, catalog, today);
	expect(refreshed.days[2]?.review).toBeUndefined();
	expect(refreshed.days[2]?.reading?.kind).toBe("related");
	expect(readingPlan(data, [first], today).connection).toBeUndefined();
});
test("future Cowork picks are reserved until their day and dropped if unavailable", () => {
	const data = empty();
	data.history[first.bookId] = entry();
	const lead = {
		idea: first.id,
		kind: "review" as const,
		reason: reasons.review[0],
	};
	const later = {
		idea: next.id,
		kind: "related" as const,
		reason: reasons.related[0],
		day: 4,
	};
	const choice = { ...lead, schedule: [{ ...lead, day: 2 }, later] };
	const plan = readingPlan(data, catalog, today, choice);
	expect(plan.days[2]?.review).toBe(first);
	expect(plan.days[4]?.reading?.story).toBe(next);
	expect(plan.days[4]?.suggestion).toEqual(later);
	expect(plan.days.filter((d) => d.reading?.story === next)).toHaveLength(1);
	expect(
		readingPlan(data, [first], today, choice).days[4]?.suggestion,
	).toBeUndefined();
	expect(
		readingPlan(data, catalog, new Date(2027, 0, 2), choice).days.some(
			(d) => d.suggestion,
		),
	).toBe(false);
	expect(
		readingPlan(data, catalog, today, { ...lead, reason: "invalid" }).days[2]
			?.suggestion,
	).toBeUndefined();
});

test("a fresh suggestion keeps its planned day after midnight", () => {
	const data = empty();
	const monday = readingPlan(data, catalog, new Date(2026, 11, 21));
	const tuesday = readingPlan(data, catalog, new Date(2026, 11, 22));
	expect(tuesday.days[1]?.reading?.story).toEqual(
		monday.days[1]?.reading?.story,
	);
});

test("a pick only explains signals the reader actually gave", () => {
	const data = empty();
	const item = { story: first, kind: "start" as const };
	expect(readingReason(item, data)).toBeUndefined();
	data.likes.push(first.bookId);
	expect(readingReason(item, data)).toBe("From a book you liked.");
	data.saved.push(first.id);
	expect(readingReason(item, data)).toBe("From your saved ideas.");
	expect(readingReason({ ...item, kind: "resume" }, data)).toBe(
		"Pick up where you left off.",
	);
});
