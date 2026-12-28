import type { FriendsSnapshot, Journal, Reader, Sharing } from "../types";
import { demo } from "./demo";

import { todayIndex } from "./calendar";

export function fromSnapshot(
	{ journal, ...live }: FriendsSnapshot,
	owner: string,
): Journal {
	return { ...journal, live: { ...live, owner } };
}

export function readersFor(journal: Journal): readonly Reader[] {
	return journal.live
		? [
				journal.live.me,
				...journal.live.readers.filter((r) => r.id !== journal.live?.me.id),
			]
		: demo().readers;
}

export function sharingFor(reader: Reader, journal: Journal): Sharing {
	if (reader.id === self(journal).id) return journal.sharing;
	const sample = !journal.live;
	return (
		reader.sharing ?? {
			time: sample,
			books: sample,
			reminders: sample,
			leaderboard: sample,
		}
	);
}

export function self(journal: Journal): Reader {
	if (journal.live) return journal.live.me;
	const { me } = demo();
	if (!journal.todayMinutes) return me;
	const days = [...me.days];
	days[todayIndex(journal)] = journal.todayMinutes;
	return { ...me, days };
}

export function friends(journal: Journal) {
	const accepted = new Set(journal.friends);
	return readersFor(journal).filter((reader) => accepted.has(reader.id));
}

export function week(reader: Reader, previous = false): readonly number[] {
	return previous ? reader.days.slice(-14, -7) : reader.days.slice(-7);
}

export function minutes(reader: Reader) {
	return week(reader).reduce((total, value) => total + value, 0);
}

export function sharedDays(reader: Reader, journal: Journal) {
	const mine = week(self(journal));
	return week(reader).filter((value, index) => value && mine[index]).length;
}

function consecutive(days: readonly number[], end: number) {
	if (!days[end]) end--;
	let start = end;
	while (days[start]) start--;
	return end - start;
}

export function streak(reader: Reader, journal?: Journal) {
	return reader.streak ?? consecutive(reader.days, todayIndex(journal));
}

export function sharedStreak(reader: Reader, journal: Journal) {
	const viewer = self(journal);
	const today = todayIndex(journal);
	const both = viewer.days[today] && reader.days[today];
	function run(person: Reader) {
		const throughYesterday = !both && person.days[today];
		return streak(person, journal) - (throughYesterday ? 1 : 0);
	}
	return Math.min(run(viewer), run(reader));
}

export function ranking(journal: Journal, previous = false) {
	const group = friends(journal).filter(
		(r) => sharingFor(r, journal).leaderboard,
	);
	if (journal.sharing.leaderboard) group.push(self(journal));
	const rows = group
		.map((reader) => ({
			reader,
			count: week(reader, previous).filter(Boolean).length,
			rank: 0,
		}))
		.sort((a, b) => b.count - a.count);
	for (const [index, row] of rows.entries()) {
		const above = rows[index - 1];
		row.rank = above?.count === row.count ? above.rank : index + 1;
	}
	return rows;
}
