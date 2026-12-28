import { expect, test } from "bun:test";
import type { FriendsSnapshot, Sharing } from "../types";
import {
	fromSnapshot,
	readersFor,
	self,
	friends,
	ranking,
	streak,
	sharedStreak,
	sharedDays,
	sharingFor,
} from "./stats";
import { calendarRange, todayIndex, weekRange } from "./calendar";
import { goalSummary, maxSharedDays } from "../profiles/goal";
import { initial, me } from "./sample";

function live(overrides: Partial<Sharing> = {}) {
	const days = Array.from({ length: 42 }, (_, i) =>
		i === 34 || i === 35 ? 10 : 0,
	);
	const sharing = {
		time: false,
		books: false,
		reminders: false,
		leaderboard: false,
		...overrides,
	};
	const friend = { ...me, id: "friend", sharing, days };
	const snapshot: FriendsSnapshot = {
		journal: {
			...initial,
			friends: [friend.id],
			cheersReceived: [],
			remindersReceived: [],
			goals: { friend: 6 },
		},
		me: { ...me, days },
		readers: [friend],
		inviteCode: "code",
		date: "2026-12-28",
		todayIndex: 35,
	};
	return { journal: fromSnapshot(snapshot, "owner"), friend };
}

test("live contacts and privacy preferences stay separate from the sample readers", () => {
	const { journal, friend } = live();
	expect(readersFor(journal).map((r) => r.id)).toEqual(["you", "friend"]);
	expect(friends(journal)).toEqual([friend]);
	expect(self(journal).days[35]).toBe(10);
	expect(sharingFor(friend, journal).time).toBe(false);
	expect(sharingFor({ ...me, id: friend.id }, journal).books).toBe(false);
	expect(ranking(journal).map((r) => r.reader.id)).toEqual(["you"]);
	expect(
		ranking(live({ leaderboard: true }).journal).map((r) => r.rank),
	).toEqual([1, 1]);
});

test("Monday, Sunday and the previous week use local calendar boundaries across New Year", () => {
	const { journal, friend } = live();
	expect(todayIndex(journal)).toBe(35);
	expect(weekRange(journal)).toBe("Dec 28 – Jan 3");
	expect(weekRange(journal, true)).toBe("Dec 21–27");
	expect(calendarRange(journal)).toBe("Nov 23 – Jan 3");
	expect(streak(friend, journal)).toBe(2);
	expect(streak({ ...friend, streak: 100 }, journal)).toBe(100);
	expect(sharedStreak(friend, journal)).toBe(2);
	expect(sharedDays(friend, journal)).toBe(1);
	expect(maxSharedDays(friend, journal)).toBe(7);
	expect(goalSummary(friend, journal)).toBe("5 more days together.");
	if (!journal.live) throw Error("Missing live data");
	const sunday = {
		...journal,
		live: { ...journal.live, date: "2027-01-03", todayIndex: 41 },
	};
	expect(maxSharedDays(friend, sunday)).toBe(2);
	expect(streak(friend, sunday)).toBe(0);
	expect(weekRange(sunday)).toBe("Dec 28 – Jan 3");
	expect(weekRange(initial)).toBe("Sep 14–20");
	expect(calendarRange(initial)).toBe("Aug 10 – Sep 20");
});
