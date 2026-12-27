import { marks } from "./marks";
import { ThisWeek } from "./ThisWeek";
import { account } from "../account/port";
import { ChevronLeft, ChevronRight, ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { statistics } from "../recall/model";
import type { Story } from "@riffle/core/catalog";
import { openLink } from "../navigation";
import { uniqueBooks, ContinueReading } from "../library/Library";
import { Jacket } from "../library/Bookshelf";
import { summary, dayKey } from "@riffle/core/library";
import { useSession } from "../library/session";
import { calendar, duration, startOf, type Period } from "./calendar";
import "./stats.css";

export function ReadingStats({ stories }: { stories: readonly Story[] }) {
	const { data } = useSession();
	const books = uniqueBooks(stories).filter((b) => data.history[b.bookId]);
	const today = new Date();
	const [period, setPeriod] = useState<Period>("Month");
	const [anchor, setAnchor] = useState<Date | null>(null);
	const [selected, select] = useState("");
	const date = anchor ?? today;
	const { days, active, ms, last, title } = calendar(date, period, data, books);
	const { dna } = summary(data, books, last, days.length);
	const { ms: total, streak } = summary(data, books, today, 0);
	const recall = statistics(data);
	const complete = books.filter((b) => data.history[b.bookId]?.completed);
	const detail =
		days.find((d) => d.key === selected) ??
		[...days].reverse().find((d) => d.ms > 0);
	function change(next: Period, value: Date | null) {
		setPeriod(next);
		setAnchor(value);
		select("");
	}
	const currentPeriod =
		startOf(date, period).getTime() === startOf(today, period).getTime();
	const busiest = days.reduce((best, day) => (day.ms > best.ms ? day : best));
	const peak = busiest.ms;
	return (
		<div className="stats-page">
			<header>
				<h1>Reading stats</h1>
				<a href="#/library" onClick={openLink}>
					View library <ArrowUpRight />
				</a>
			</header>
			<dl className="totals" aria-label="All-time totals and current streak">
				{[
					["Total reading time", duration(total)],
					["Books finished", complete.length],
					["Current streak", streak + (streak === 1 ? " day" : " days")],
					[
						"Saved ideas",
						stories.filter((s) => data.saved.includes(s.id)).length,
					],
				].map(([label, value], i) => (
					<div key={label}>
						<dt>{label}</dt>
						<dd>{value}</dd>
						<svg
							viewBox="0 0 64 64"
							fill="none"
							stroke="currentColor"
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-hidden="true"
						>
							<path d={marks[i]} />
						</svg>
					</div>
				))}
			</dl>
			<ThisWeek key={account?.owner} stories={stories} />
			<div className="activity-heading">
				<h2>Reading activity</h2>
				<div className="periods">
					{(["Week", "Month", "Year"] as const).map((p) => (
						<button
							key={p}
							type="button"
							aria-pressed={period === p}
							onClick={() => change(p, anchor)}
						>
							{p}
						</button>
					))}
				</div>
			</div>
			<div className="journal">
				<section className="calendar">
					<div className="date-nav">
						<h3 aria-live="polite">{title}</h3>
						{!currentPeriod && (
							<button type="button" onClick={() => change(period, null)}>
								Today
							</button>
						)}
						{[-1, 1].map((n) => (
							<button
								key={n}
								type="button"
								aria-label={
									(n < 0 ? "Previous " : "Next ") + period.toLowerCase()
								}
								disabled={n === 1 && currentPeriod}
								onClick={() => change(period, startOf(date, period, n))}
							>
								{n < 0 ? <ChevronLeft /> : <ChevronRight />}
							</button>
						))}
					</div>
					<p>
						{duration(ms)} across {active} reading{" "}
						{active === 1 ? "day" : "days"}
					</p>
					{period === "Year" ? (
						<div className="year-grid">
							{Array.from({ length: 12 }, (_, i) => {
								const month = new Date(date.getFullYear(), i, 1);
								const time = days.reduce(
									(sum, d) => sum + (d.date.getMonth() === i ? d.ms : 0),
									0,
								);
								return (
									<button
										type="button"
										key={month.getTime()}
										disabled={month > today}
										onClick={() => change("Month", month)}
										data-read={time > 0}
									>
										{month.toLocaleDateString("en", { month: "short" })}
										<small>{duration(time)}</small>
									</button>
								);
							})}
						</div>
					) : (
						<div className="day-grid">
							{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
								(label) => (
									<span key={label}>{label}</span>
								),
							)}
							{days.map((d, i) => (
								<button
									key={d.key}
									type="button"
									style={
										i === 0
											? { gridColumnStart: 1 + ((d.date.getDay() + 6) % 7) }
											: undefined
									}
									disabled={d.date > today}
									aria-current={d.key === dayKey(today) ? "date" : undefined}
									aria-pressed={detail?.key === d.key}
									aria-label={d.date.toDateString() + ", " + duration(d.ms)}
									data-level={d.ms ? Math.ceil((3 * d.ms) / peak) : 0}
									onClick={() => select(d.key)}
								>
									{d.date.getDate()}
									{d.ms > 0 && <small>{duration(d.ms)}</small>}
								</button>
							))}
						</div>
					)}
					<div className="day-detail" aria-live="polite">
						{detail ? (
							<>
								<h3>
									{detail.date.toLocaleDateString("en", {
										weekday: "long",
										month: "short",
										day: "numeric",
									})}
								</h3>
								{detail.readings.map(({ book, ms }) => (
									<a
										key={book.bookId}
										href={"#/book/" + book.id}
										onClick={openLink}
									>
										<Jacket story={book} />
										{book.title}
										<span>{duration(ms)}</span>
									</a>
								))}
								{!detail.ms && <p>No reading recorded on this day.</p>}
							</>
						) : (
							<p>
								{currentPeriod
									? "Read a passage to see your time here."
									: "No reading recorded this " + period.toLowerCase() + "."}
							</p>
						)}
					</div>
				</section>
				<aside>
					<section>
						<h2>Reading DNA</h2>
						{dna.length ? (
							<>
								{dna.map((row) => (
									<div className="dna" key={row.name}>
										<span>{row.name}</span>
										<progress
											value={row.percent}
											max={100}
											aria-label={row.name}
										/>
										{row.percent}%
									</div>
								))}
								<p>Share of reading time by genre.</p>
							</>
						) : (
							<p>Your genre mix will appear here as you read.</p>
						)}
					</section>
					{active >= 3 ? (
						<section className="habits">
							<h2>Reading habits</h2>
							<p>Most time spent reading</p>
							<strong>
								{busiest.date.toLocaleDateString("en", {
									weekday: "short",
									month: "short",
									day: "numeric",
								})}{" "}
								· {duration(peak)}
							</strong>
							<p>Average per reading day</p>
							<strong>{duration(ms / active)}</strong>
						</section>
					) : (
						period === "Month" &&
						currentPeriod && (
							<section className="habits">
								<h2>Reading habits</h2>
								<p>
									Read on three days this month to see your daily average and
									busiest day.
								</p>
							</section>
						)
					)}
					<section>
						<h2>Delayed recall</h2>
						{recall.assessed ? (
							<>
								{recall.groups.map(
									(row) =>
										row.assessed > 0 && (
											<p key={row.label}>
												{row.label} · {row.success} of {row.assessed} correct
											</p>
										),
								)}
								<p>Latest answer per idea, across all time.</p>
							</>
						) : (
							<p>
								Answer a follow-up question in Discover to see what you
								remembered.
							</p>
						)}
						{(recall.uncertain > 0 || recall.skipped > 0) && (
							<p>
								{recall.uncertain} unassessed · {recall.skipped} skipped
							</p>
						)}
					</section>
				</aside>
			</div>
			<ContinueReading stories={stories} />
		</div>
	);
}
