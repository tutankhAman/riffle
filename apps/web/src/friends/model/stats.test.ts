import { expect, test } from "bun:test";
import { apply } from "./journal";
import { initial, me, readers } from "./sample";
import {
	friends,
	minutes,
	ranking,
	self,
	sharedDays,
	sharedStreak,
	streak,
	week,
} from "./stats";

test("each reader has six weeks of activity ending this Sunday", () => {
	for (const person of readers) {
		expect(person.days).toHaveLength(42);
		expect(person.days[41]).toBe(0);
		expect(person.days.every((n) => Number.isInteger(n) && n >= 0)).toBe(true);
	}
	expect(new Set(readers.map((r) => r.avatar)).size).toBe(readers.length);
	expect(new Set(readers.map((r) => r.id)).size).toBe(readers.length);
	expect(new Set(readers.map((r) => r.handle)).size).toBe(readers.length);
});

test("the shared goal counts calendar days, with streaks carried through Saturday until midnight", () => {
	const mira = friends(initial).find((r) => r.id === "mira");
	if (!mira) throw Error("Missing Mira");
	expect(week(me)).toEqual([15, 20, 0, 30, 25, 0, 0]);
	expect(minutes(me)).toBe(90);
	expect(streak(me)).toBe(2);
	expect(streak(mira)).toBe(18);
	expect(sharedDays(mira, initial)).toBe(4);
	expect(sharedStreak(mira, initial)).toBe(2);
});

test("the leaderboard counts days once, gives ties the same rank and skips the places taken", () => {
	const board = ranking(initial);
	expect(
		board
			.slice(0, 3)
			.map((entry) => [entry.reader.id, entry.rank, entry.count]),
	).toEqual([
		["mira", 1, 6],
		["noah", 2, 5],
		["you", 3, 4],
	]);
	expect(board.slice(3, 6).map((entry) => entry.rank)).toEqual([4, 4, 6]);
	expect(
		ranking(initial, true)
			.slice(0, 3)
			.map((entry) => [entry.reader.id, entry.count]),
	).toEqual([
		["mira", 7],
		["noah", 6],
		["isha", 5],
	]);
	expect(
		ranking({
			...initial,
			sharing: { ...initial.sharing, leaderboard: false },
		}).map((entry) => entry.reader.id),
	).not.toContain("you");
	expect(ranking({ ...initial, friends: [] })).toEqual([
		{ reader: me, count: 4, rank: 1 },
	]);
});

test("logging Saturday completes the shared goal with Mira and ties Noah in second place", () => {
	const mira = friends(initial).find((person) => person.id === "mira");
	if (!mira) throw Error("Missing Mira");
	const logged = apply(initial, { type: "log", minutes: 15 });
	const reader = self(logged);
	expect(week(reader)).toEqual([15, 20, 0, 30, 25, 15, 0]);
	expect(minutes(reader)).toBe(105);
	expect(streak(reader)).toBe(3);
	expect(sharedDays(mira, logged)).toBe(5);
	expect(logged.goals.mira).toBe(sharedDays(mira, logged));
	expect(sharedStreak(mira, logged)).toBe(3);
	expect(
		ranking(logged)
			.filter((row) => row.rank === 2)
			.map((row) => row.reader.id),
	).toEqual(["noah", "you"]);
	expect(week(reader, true)).toEqual(week(me, true));
	expect(sharedDays(mira, initial)).toBe(4);
	expect(self(apply(logged, { type: "reset" }))).toEqual(me);
});

test("the daily log replaces today's total and accepts whole minutes up to one day", () => {
	const full = apply(initial, { type: "log", minutes: 1440 });
	expect(full.todayMinutes).toBe(1440);
	const edited = apply(full, { type: "log", minutes: 1 });
	expect(edited.todayMinutes).toBe(1);
	for (const minutes of [-1, 1.5, 1441, NaN])
		expect(apply(edited, { type: "log", minutes })).toEqual(edited);
	expect(apply(edited, { type: "log", minutes: 0 })).toEqual({
		...initial,
		earned: [...initial.earned, "cup"],
	});
});
