import { self, sharedDays, todayIndex } from "../model";
import type { Journal, Reader } from "../types";

export function maxSharedDays(reader: Reader, journal: Journal) {
	const today = todayIndex(journal);
	const counted = reader.days[today] && self(journal).days[today];
	return sharedDays(reader, journal) + 41 - today + (counted ? 0 : 1);
}

export function goalSummary(reader: Reader, journal: Journal) {
	const goal = journal.goals[reader.id];
	const count = sharedDays(reader, journal);
	if (!goal)
		return count + (count === 1 ? " day" : " days") + " together this week";
	const remaining = goal - count;
	if (remaining <= 0) return "You reached your goal this week!";
	const limit = maxSharedDays(reader, journal);
	if (goal > limit)
		return (
			"Up to " +
			limit +
			(limit === 1 ? " shared day" : " shared days") +
			" possible this week."
		);
	return remaining === 1
		? "One more day together."
		: remaining + " more days together.";
}
