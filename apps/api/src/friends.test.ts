import { describe, expect, test } from "bun:test";
import { calendar, portrait, reading, sharedDays } from "./friendsActivity";

const saturday = calendar(Date.UTC(2026, 8, 19), 0);
const profile = {
	id: "4636fe30-323b-46e6-a646-57cb638aa67a",
	handle: "reader-1111111111",
	name: "Elena",
};
const partial = {
	days: { "2026-9-19": 180000, "2026-09-18": 250 },
	at: 12,
	completed: null,
	title: "Second book",
	author: "Zara",
	genre: "fiction",
};
const finished = {
	...partial,
	days: { "2026-9-19": 120000, "2026-9-20": 60000 },
	completed: 20,
	title: "First book",
	author: "Sal",
};
const activity = {
	books: [partial, finished],
	logs: [{ day: "2026-09-19", minutes: 5 }],
};
const sharing = {
	time: false,
	books: false,
	leaderboard: true,
	reminders: false,
};

describe("Friends calendar", () => {
	test("keeps a Monday-to-Sunday grid through a local year boundary", () => {
		const midnight = Date.UTC(2024, 0, 1);
		expect(calendar(midnight, 480)).toMatchObject({
			date: "2023-12-31",
			todayIndex: 41,
		});
		expect(calendar(midnight - 60000, -330)).toMatchObject({
			date: "2024-01-01",
			todayIndex: 35,
		});
	});
	test("totals synced reading and manual minutes once, excluding future activity", () => {
		const reader = reading(profile, activity, saturday, sharing, true);
		expect(reader.id).toBe("you");
		expect(reader.days).toHaveLength(42);
		expect(reader.days.slice(-3)).toEqual([1, 10, 0]);
		expect(reader.streak).toBe(2);
		expect(reader.current).toBe("Second book");
		expect(reader.finished).toEqual(["First book"]);
		expect(reader.authors).toEqual({
			"First book": "Sal",
			"Second book": "Zara",
		});
		expect(sharedDays(reader, reader)).toBe(2);
	});
	test("counts long streaks beyond the visible calendar and allows today to be unfinished", () => {
		const logs = Array.from({ length: 70 }, (_, i) => ({
			day: new Date(Date.UTC(2026, 8, 18 - i)).toISOString().slice(0, 10),
			minutes: 6,
		}));
		const reader = reading(profile, { books: [], logs }, saturday, sharing);
		expect(reader.streak).toBe(70);
		expect(reader.days.at(-2)).toBe(0);
	});
});

describe("Friends visibility", () => {
	test("identities for requests and invitations reveal neither preferences nor activity", () => {
		const reader = portrait({ ...profile, name: "email@example.com" });
		expect(reader.name).toBe("Reader");
		expect(reader.days.some(Boolean)).toBe(false);
		expect(Object.values(reader.sharing).some(Boolean)).toBe(false);
		expect(reader.streak).toBe(0);
	});
	test("private stats are redacted at the response boundary", () => {
		const reader = reading(profile, activity, saturday, sharing);
		expect(reader.days.slice(-3)).toEqual([1, 1, 0]);
		expect(reader.current).toBeNull();
		expect(reader.finished).toEqual([]);
		expect(reader.genres).toEqual([]);
		expect(reader.authors).toEqual({});
		expect(reader.sharing).toEqual(sharing);
	});
	test("independently opting in to books does not expose minutes", () => {
		const reader = reading(profile, activity, saturday, {
			...sharing,
			books: true,
		});
		expect(reader.days.at(-2)).toBe(1);
		expect(reader.current).toBe("Second book");
		expect(reader.genres).toEqual(["Fiction"]);
	});
});
