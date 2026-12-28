import {
	ArrowLeft,
	ArrowRight,
	BookOpen,
	ChevronRight,
	Flame,
	UsersRound,
} from "lucide-react";
import { useJournalView } from "../view";
import { openLink } from "../../navigation";
import { duration } from "../../profile/calendar";
import {
	calendarDay,
	calendarRange,
	minutes,
	self,
	sharingFor,
	sharedDays,
	streak,
	todayIndex,
	week,
} from "../model";
import type { Journal, Reader, ReaderProps } from "../types";
import { Avatar, BookCover, bookAuthor, Cheer, ProgressRing } from "../ui";
import "./profile.css";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dateLabel = new Intl.DateTimeFormat("en", {
	weekday: "short",
	month: "long",
	day: "numeric",
});

function Activity({
	reader,
	showTime,
	journal,
}: {
	reader: Reader;
	showTime: boolean;
	journal: Journal;
}) {
	const viewer = self(journal);
	const today = todayIndex(journal);
	const [compareDays, compare] = useJournalView("together", false);
	const together = compareDays && reader.id !== viewer.id;
	const [selection, select] = useJournalView("day", today);
	const selected = Math.min(selection, today);
	const timed = !together && showTime;
	const activity = reader.days.map((value, i) => {
		const date = calendarDay(journal, i);
		const both = value && viewer.days[i];
		const read = together ? !!both : value > 0;
		let status = "No reading";
		if (i > today) status = "Upcoming";
		else if (together) {
			if (both) status = "Both read";
			else if (value) status = "Only " + reader.name.split(" ")[0] + " read";
			else if (viewer.days[i]) status = "Only you read";
		} else if (read) status = timed ? duration(value * 60000) : "Read";
		const level = timed ? Math.min(3, Math.ceil(value / 10)) : read ? 2 : 0;
		return {
			date,
			read,
			level,
			label: dateLabel.format(date) + " · " + status,
		};
	});
	const active = activity.filter((day) => day.read).length;
	return (
		<section className="friends-panel reader-history">
			<div className="friends-row">
				<h2>Reading activity</h2>
				{reader.id !== viewer.id && (
					<button
						type="button"
						aria-pressed={together}
						onClick={() => compare(!together)}
					>
						<UsersRound /> Together
					</button>
				)}
			</div>
			<p aria-live="polite">
				{active} {active === 1 ? "day" : "days"}{" "}
				{together ? "together" : "read"} · {calendarRange(journal)}
			</p>
			<div
				className="reader-dates"
				role="radiogroup"
				aria-label="Select a reading day"
			>
				{weekdays.map((day) => (
					<span key={day} aria-hidden="true">
						{day}
					</span>
				))}
				{activity.map(({ date, level, label }, i) => (
					<label key={date.getTime()} data-level={i > today ? "future" : level}>
						<input
							type="radio"
							name="reading-day"
							checked={i === selected}
							disabled={i > today}
							aria-label={label}
							aria-current={i === today ? "date" : undefined}
							onChange={() => select(i)}
						/>
						{date.getDate()}
					</label>
				))}
			</div>
			<div className="reader-key">
				<span data-level={0} /> {together ? "Other days" : "No reading"}
				{timed ? (
					<>
						<span data-level={1} /> 1–10
						<span data-level={2} /> 11–20
						<span data-level={3} /> 21+ min
					</>
				) : (
					<>
						<span data-level={2} /> {together ? "Both read" : "Read"}
					</>
				)}
			</div>
			<p className="reader-date-summary" aria-live="polite">
				{activity[selected]?.label}
			</p>
		</section>
	);
}

function Books({ reader, viewer }: { reader: Reader; viewer: Reader }) {
	const { current, finished, genres } = reader;
	const own = reader.id === viewer.id;
	const shared = genres.filter((genre) => viewer.genres.includes(genre));
	return (
		<section className="friends-panel reader-books">
			{current && (
				<>
					<h2>Currently reading</h2>
					<div className="reader-current">
						<BookCover title={current} />
						<div>
							<h3>{current}</h3>
							<p>{reader.authors?.[current] ?? bookAuthor(current)}</p>
						</div>
					</div>
				</>
			)}
			{finished.length > 0 && (
				<>
					<h2>Recently finished</h2>
					<ul>
						{finished.slice(0, 3).map((title, i) => (
							<li key={title + i}>
								<BookCover title={title} />
								{title}
							</li>
						))}
					</ul>
				</>
			)}
			{genres.length > 0 && (
				<div className="reader-genres">
					<strong>
						{own || !shared.length ? "Favourite genres" : "Genres in common"}
					</strong>
					<p>{(shared.length ? shared : genres).join(" · ")}</p>
				</div>
			)}
		</section>
	);
}

export function Profile(props: ReaderProps) {
	const { reader, journal } = props;
	const viewer = self(journal);
	const own = reader.id === viewer.id;
	const { books, time } = sharingFor(reader, journal);
	const showShelf =
		books &&
		!!(reader.current || reader.finished.length || reader.genres.length);
	const goal = journal.goals[reader.id];
	const both = sharedDays(reader, journal);
	const days = week(reader).filter(Boolean).length;
	return (
		<div className="friends-stack">
			<div className="friends-row">
				<a href="/friends" className="friends-link" onClick={openLink}>
					<ArrowLeft /> Friends
				</a>
				{own ? (
					<a
						href="/friends/people?sharing"
						className="friends-link"
						onClick={openLink}
					>
						Manage sharing <ArrowRight />
					</a>
				) : (
					<Cheer {...props} />
				)}
			</div>
			<section className="reader-bio">
				<div className="reader-name">
					<Avatar reader={reader} size={84} />
					<div>
						<h1>{own ? "Your profile" : reader.name}</h1>
						<p>@{reader.handle}</p>
						<strong>{reader.personality}</strong>
					</div>
				</div>
				<dl>
					<div>
						<dt>Day streak</dt>
						<dd>
							<Flame />
							{streak(reader, journal)}
						</dd>
					</div>
					<div>
						<dt>Days this week</dt>
						<dd>{days}</dd>
					</div>
					{time && (
						<div>
							<dt>Time this week</dt>
							<dd>{duration(minutes(reader) * 60000)}</dd>
						</div>
					)}
					{books && (
						<div>
							<dt>Books finished</dt>
							<dd>{reader.finished.length}</dd>
						</div>
					)}
				</dl>
			</section>
			{own ? (
				<div className="friends-row reader-sharing">
					<p>Only the stats and books you share appear here.</p>
					<a
						href="/friends/achievements"
						className="friends-link"
						onClick={openLink}
					>
						Your stamps <ChevronRight />
					</a>
				</div>
			) : (
				<a
					className="reader-goal"
					href={"/friends/streak/" + reader.id}
					onClick={openLink}
				>
					{goal ? (
						<ProgressRing value={both} total={goal} size={52} />
					) : (
						<BookOpen />
					)}
					<span>
						<strong>{goal ? "Shared goal" : "Read together"}</strong>
						<small>
							{both} {both === 1 ? "day" : "days"} together this week
						</small>
					</span>
					<ChevronRight />
				</a>
			)}
			<div className="reader-panels" data-shelf={showShelf}>
				<Activity
					journal={journal}
					key={reader.id}
					reader={reader}
					showTime={time}
				/>
				{showShelf && <Books reader={reader} viewer={viewer} />}
			</div>
		</div>
	);
}
