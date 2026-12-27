import { Clock3, Flame, CircleCheck } from "lucide-react";
import { useState } from "react";
import { statistics } from "../recall/model";
import type { Story } from "@riffle/core/catalog";
import { openLink } from "../navigation";
import { uniqueBooks, ResumeLink } from "../library/Library";
import { summary, metrics } from "@riffle/core/library";
import { useSession } from "../library/session";
export function ReadingStats({ stories }: { stories: readonly Story[] }) {
	const { data } = useSession();
	const recall = statistics(data);
	const books = uniqueBooks(stories).filter(
		(item) => data.history[item.bookId],
	);
	const [monthly, setMonthly] = useState(false);
	const today = new Date();
	const { ms, dna, streak } = summary(
		data,
		books,
		today,
		monthly ? today.getDate() : 30,
	);
	const month = today.toLocaleDateString("en", { month: "long" });
	const days = new Set(
		books.flatMap((book) =>
			Object.entries(data.history[book.bookId]?.days ?? {})
				.filter(
					([key, value]) =>
						value > 0 &&
						key.startsWith(
							today.getFullYear() + "-" + (today.getMonth() + 1) + "-",
						),
				)
				.map(([key]) => key),
		),
	);
	const started = books.filter(
		(item) => metrics(item, data.history[item.bookId]).units > 0,
	);
	const completed = started.filter(
		(item) => data.history[item.bookId]?.completed,
	);
	const current = books.filter(
		(item) =>
			(started.includes(item) || data.history[item.bookId]?.volume) &&
			!completed.includes(item),
	);
	return (
		<>
			<h1>Reading stats</h1>
			<div className="activity-line">
				<span>
					<Clock3 aria-hidden="true" />
					Reading time <b>{Math.floor(ms / 1000)}s</b>
				</span>
				<span>
					<Flame aria-hidden="true" />
					Day streak <b>{streak}</b>
				</span>
				<span>
					<CircleCheck aria-hidden="true" />
					Assessed answers <b>{recall.assessed}</b>
				</span>
			</div>
			<h2>Reading DNA</h2>
			<div className="actions">
				<button
					type="button"
					className="pill"
					aria-pressed={!monthly}
					onClick={() => setMonthly(false)}
				>
					Last 30 days
				</button>
				<button
					type="button"
					className="pill"
					aria-pressed={monthly}
					onClick={() => setMonthly(true)}
				>
					This month
				</button>
			</div>
			<small>
				{monthly
					? "Share of active source reading time from " +
						month +
						" 1 through today"
					: "Share of active source reading time over the last 30 days"}
			</small>
			{monthly && (
				<p role="status">
					{days.size < 3 || !dna[0]
						? "Read on three days this month to see your portrait."
						: "You read on " +
							days.size +
							" days in " +
							month +
							". You spent the most time with " +
							dna[0].name +
							" (" +
							dna[0].percent +
							"%)."}
				</p>
			)}
			{dna.length ? (
				dna.map((row) => (
					<div className="dna" key={row.name}>
						<span>{row.name}</span>
						<progress value={row.percent} max={100} aria-label={row.name} />
						{row.percent}%
					</div>
				))
			) : (
				<p>Spend time with an original passage to see your genre mix.</p>
			)}
			<h2>Delayed recall</h2>
			<small>
				Latest result per idea. A missed answer returns in 10 minutes, a partial
				or uncertain answer in a day and a correct one in a week. Skip retires
				the question.
			</small>
			{recall.groups.map(
				(row) =>
					row.assessed > 0 && (
						<p key={row.label}>
							{row.label} · {row.success} of {row.assessed} assessed answers
							successful
						</p>
					),
			)}
			<div className="fine">
				{recall.uncertain} unassessed · {recall.skipped} skipped
			</div>
			<h2>Continue reading</h2>
			{current.map((item) => (
				<div className="actions" key={item.bookId}>
					<ResumeLink story={item} />
					<a onClick={openLink} href={"#/book/" + item.id}>
						{item.title}
					</a>
				</div>
			))}
			<div className="actions">
				<a className="pill" href="#/library" onClick={openLink}>
					View library
				</a>
			</div>
		</>
	);
}
