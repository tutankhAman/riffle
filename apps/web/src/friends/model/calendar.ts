import type { Journal } from "../types";

const fixture = { date: "2026-09-19", todayIndex: 40 };
const monthDay = new Intl.DateTimeFormat("en", {
	month: "short",
	day: "numeric",
});

export function todayIndex(journal?: Journal) {
	return (journal?.live ?? fixture).todayIndex;
}

export function calendarDay(journal: Journal, index = todayIndex(journal)) {
	const date = new Date((journal.live ?? fixture).date + "T12:00:00");
	date.setDate(date.getDate() + index - todayIndex(journal));
	return date;
}

export function calendarRange(journal: Journal, first = 0, last = 41) {
	const start = calendarDay(journal, first);
	const end = calendarDay(journal, last);
	return (
		monthDay.format(start) +
		(start.getMonth() === end.getMonth()
			? "–" + end.getDate()
			: " – " + monthDay.format(end))
	);
}

export function weekRange(journal: Journal, previous = false) {
	return previous
		? calendarRange(journal, 28, 34)
		: calendarRange(journal, 35, 41);
}
