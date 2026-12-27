import { dayKey, type ReaderData } from "@riffle/core/library";
import type { Story } from "@riffle/core/catalog";

export type Period = "Week" | "Month" | "Year";
export function duration(ms: number) {
	if (!ms) return "0 min";
	if (ms < 60000) return "<1 min";
	const minutes = Math.floor(ms / 60000);
	if (minutes < 60) return minutes + " min";
	return (
		Math.floor(minutes / 60) +
		"h" +
		(minutes % 60 ? " " + (minutes % 60) + "m" : "")
	);
}
export function startOf(date: Date, period: Period, offset = 0) {
	const y = date.getFullYear(),
		m = date.getMonth();
	if (period === "Year") return new Date(y + offset, 0, 1);
	if (period === "Month") return new Date(y, m + offset, 1);
	return new Date(
		y,
		m,
		date.getDate() - ((date.getDay() + 6) % 7) + 7 * offset,
	);
}
export function calendar(
	date: Date,
	period: Period,
	data: ReaderData,
	books: Story[],
) {
	const start = startOf(date, period),
		end = startOf(date, period, 1);
	const days = [];
	const cursor = new Date(start);
	while (cursor < end) {
		const key = dayKey(cursor);
		const readings = books.flatMap((book) => {
			const ms = data.history[book.bookId]?.days[key] ?? 0;
			return ms > 0 ? [{ book, ms }] : [];
		});
		days.push({
			date: new Date(cursor),
			key,
			readings,
			ms: readings.reduce((sum, r) => sum + r.ms, 0),
		});
		cursor.setDate(cursor.getDate() + 1);
	}
	const ms = days.reduce((sum, d) => sum + d.ms, 0);
	const active = days.filter((d) => d.ms > 0).length;
	const last = new Date(end);
	last.setDate(end.getDate() - 1);
	const title =
		period === "Week"
			? new Intl.DateTimeFormat("en", {
					month: "short",
					day: "numeric",
					year: "numeric",
				}).formatRange(start, last)
			: start.toLocaleDateString("en", {
					month: period === "Month" ? "long" : undefined,
					year: "numeric",
				});
	return { days, ms, active, title, last };
}
