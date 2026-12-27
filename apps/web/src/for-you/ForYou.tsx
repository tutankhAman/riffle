import { isPrepared, sourceLabel, type Story } from "@riffle/core/catalog";
import { weekOf } from "@riffle/core/weekly";
import { dayKey, displayGenre } from "@riffle/core/library";
import {
	ArrowRight,
	BookOpen,
	Brain,
	Check,
	ChevronRight,
	Headphones,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { account, live } from "../account/port";
import { Jacket } from "../library/Bookshelf";
import { useResumeTarget } from "../library/Library";
import { useSession } from "../library/session";
import { openLink } from "../navigation";
import { Review, useReadingDate, useWeeklyChoice } from "../profile/ThisWeek";
import { duration } from "../profile/calendar";
import { marks } from "../profile/marks";
import { readingPlan, estimate, type Reading } from "./plan";
import cowork from "./cowork.svg";
import "./for-you.css";

function Ink({ index }: { index: number }) {
	return (
		<svg
			className="fy-ink"
			viewBox="0 0 64 64"
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d={marks[index]} />
		</svg>
	);
}

function ReadingLink({
	item,
	featured = false,
}: {
	item: Reading;
	featured?: boolean;
}) {
	const { story, kind } = item;
	const { data } = useSession();
	const entry = kind === "resume" ? data.history[story.bookId] : undefined;
	const target = useResumeTarget(story, entry);
	const full = isPrepared(story) && story.access === "complete";
	const bookmark =
		full && entry?.volume?.edition === story.editionId
			? entry.volume
			: undefined;
	const href = kind === "resume" ? target.href : "#/read/" + story.id;
	const position =
		bookmark?.position ?? (full ? story.sourceOrdinal : undefined) ?? 0;
	const description = bookmark
		? "Paragraph " + (bookmark.position + 1)
		: sourceLabel(story);
	const time = bookmark ? undefined : "About " + estimate(story) + " min";
	const action =
		kind === "resume"
			? "Continue reading"
			: kind === "related"
				? "Read passage"
				: "Start reading";
	if (!featured)
		return (
			<a className="fy-task" href={href} onClick={openLink}>
				<span>
					<BookOpen />
				</span>
				<div>
					<h3>{story.title}</h3>
					<p>
						{action}
						{time && " · " + time.toLowerCase()}
					</p>
				</div>
				<ChevronRight />
			</a>
		);
	return (
		<section className="fy-pick" aria-label="Today’s pick">
			<Jacket story={story} />
			<div className="fy-copy">
				<strong>Today’s pick{time && " · " + time}</strong>
				<h2>{story.title}</h2>
				<p>
					{story.author} · {description}
				</p>
				<p>
					{bookmark
						? "Pick up where you left off."
						: (story.hook &&
								(isPrepared(story) ? "“" + story.hook + "”" : story.hook)) ||
							(data.saved.includes(story.id)
								? "From your saved ideas."
								: kind === "related"
									? "A connection to a passage you finished."
									: isPrepared(story)
										? displayGenre(story.genre)
										: story.genre)}
				</p>
			</div>
			<div className="fy-actions">
				<a href={href} onClick={openLink}>
					{action}
					<ArrowRight />
				</a>
				{full && import.meta.env.VITE_RIFFLE_READER_ONLY !== "true" && (
					<a
						href={"#/volume/" + story.id + "/" + position + "?listen"}
						onClick={openLink}
					>
						<Headphones />
						Listen
					</a>
				)}
			</div>
		</section>
	);
}

const shortDate = (date: Date) =>
	date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function ForYou({ stories }: { stories: readonly Story[] }) {
	const { data } = useSession();
	const today = useReadingDate();
	const { settings, saving, busy, failed, refresh } = useWeeklyChoice(
		account?.owner,
	);
	const choice =
		settings?.available && settings.enabled && settings.week === weekOf(today)
			? (settings.choice ?? undefined)
			: undefined;
	const { days, current, connection, alternative } = readingPlan(
		data,
		stories,
		today,
		choice,
	);
	const panel = useRef<HTMLDetailsElement>(null);
	useEffect(() => {
		function dismiss(e: Event) {
			if (
				panel.current?.open &&
				e.target instanceof Node &&
				!panel.current.contains(e.target)
			)
				panel.current.open = false;
		}
		document.addEventListener("pointerdown", dismiss);
		document.addEventListener("focusin", dismiss);
		return () => {
			document.removeEventListener("pointerdown", dismiss);
			document.removeEventListener("focusin", dismiss);
		};
	}, []);
	const [selected, select] = useState("");
	const [review, ask] = useState<Story>();
	const now = days[current]!;
	const day = days.find((d) => dayKey(d.date) === selected) ?? now;
	const currentWeek = days.filter((d) => d.history.length).length;
	const contributions = days.filter((d) => d.suggestion);
	const first = days[0]!.date;
	const last = days[6]!.date;
	const upcoming = days.slice(current + 1).find((d) => d.reading)
		?.reading?.story;
	const highlight = upcoming ?? alternative;
	const total = day.history.reduce((sum, item) => sum + item.ms, 0);
	return (
		<div className="stats-page for-you">
			<header>
				<h1>For you</h1>
				<details
					className="fy-settings"
					ref={panel}
					onKeyDown={(e) => {
						if (e.key === "Escape") {
							e.currentTarget.open = false;
							e.currentTarget.querySelector("summary")?.focus();
						}
					}}
				>
					<summary>
						<img src={cowork} alt="" />
						Indus Cowork
					</summary>
					<div>
						<h3>Weekly suggestions</h3>
						{contributions.length > 0 ? (
							contributions.map((d) => (
								<p key={dayKey(d.date)}>
									<b>
										{shortDate(d.date)} ·{" "}
										{d.suggestion?.kind === "review"
											? d.review?.title
											: d.reading?.story.title}
									</b>
									<br />
									{d.suggestion?.reason}
								</p>
							))
						) : (
							<p>Riffle put this plan together on your device.</p>
						)}
						{settings?.available || settings?.enabled ? (
							<>
								<p>
									Share weekly reading days, total minutes and anonymous options
									with Indus Cowork. Book names, notes and answers stay in
									Riffle. Turning this off removes the suggestions.
								</p>
								<label>
									<input
										type="checkbox"
										checked={saving ?? settings.enabled}
										disabled={busy}
										onChange={(e) => void refresh(e.currentTarget.checked)}
									/>{" "}
									Use Cowork suggestions
								</label>
								{settings.enabled && settings.available && !settings.choice && (
									<p>Waiting for a weekly suggestion.</p>
								)}
								{failed && (
									<p role="alert">Couldn’t update this setting. Try again.</p>
								)}
							</>
						) : (
							<p>
								{!account?.owner && live ? (
									<>
										{" "}
										<a href="#/login" onClick={openLink}>
											Sign in
										</a>{" "}
										to check whether Cowork suggestions are available.
									</>
								) : (
									"Cowork suggestions are unavailable here."
								)}
							</p>
						)}
					</div>
				</details>
			</header>
			{now.reading ? (
				<ReadingLink featured item={now.reading} key={now.reading.story.id} />
			) : (
				<section className="fy-rest">
					<h2>Choose your next read</h2>
					<a href="#/discover" onClick={openLink}>
						Explore Discover <ArrowRight />
					</a>
				</section>
			)}
			<h2>Your weekly plan</h2>
			<div className="fy-grid">
				<section className="fy-plan" aria-label="Your weekly plan">
					<div className="fy-line">
						<h3>
							{first.toLocaleDateString("en-US", {
								month: "long",
								day: "numeric",
							})}
							–
							{first.getMonth() === last.getMonth()
								? last.getDate()
								: shortDate(last)}
						</h3>
						<span>{currentWeek} of 7 days read</span>
					</div>
					<div className="fy-days">
						{days.map((d) => (
							<button
								key={dayKey(d.date)}
								type="button"
								aria-current={d === now ? "date" : undefined}
								aria-pressed={d === day}
								data-read={!!d.history.length}
								onClick={() => select(d === now ? "" : dayKey(d.date))}
								aria-label={
									d.date.toLocaleDateString("en-US", {
										weekday: "long",
										month: "short",
										day: "numeric",
									}) + (d.history.length ? ", read" : "")
								}
							>
								{d.date.toLocaleDateString("en-US", { weekday: "short" })}
								{d.history.length && d !== now ? (
									<Check />
								) : (
									<b>{d.date.getDate()}</b>
								)}
							</button>
						))}
					</div>
					<div aria-live="polite">
						<div className="fy-line">
							<h3>
								{day === now
									? "Today"
									: day.date.toLocaleDateString("en-US", { weekday: "long" })}
								, {shortDate(day.date)}
							</h3>
							{total > 0 && <p>{duration(total)} read</p>}
						</div>
						{day.reading && (
							<ReadingLink key={day.reading.story.id} item={day.reading} />
						)}
						{day.review && (
							<button
								type="button"
								className="fy-task"
								onClick={() => ask(day.review)}
							>
								<span>
									<Brain />
								</span>
								<div>
									<h3>{day.review.title}</h3>
									<p>Recall an idea</p>
								</div>
								<ChevronRight />
							</button>
						)}
						{day.date < now.date &&
							day.history.map(({ story, ms }) => (
								<div className="fy-task" key={story.bookId}>
									<span>
										<Check />
									</span>
									<div>
										<h3>{story.title}</h3>
										<p>{duration(ms)} read</p>
									</div>
								</div>
							))}
						{!day.review && !day.reading && !day.history.length && (
							<p>
								{day.date < now.date
									? "No reading recorded."
									: "Open day. Read at your own pace."}
							</p>
						)}
					</div>
				</section>
				<div className="fy-notes">
					<section>
						<Ink index={0} />
						<h2>Worth revisiting</h2>
						{now.review ? (
							<>
								<p>
									What do you remember from <i>{now.review.title}</i>?
								</p>
								<button type="button" onClick={() => ask(now.review)}>
									Try a quick recall <ArrowRight />
								</button>
							</>
						) : (
							<p>
								{Object.keys(data.history).length
									? "You’re caught up. Your next question will appear here when it’s due."
									: "Finish a passage to unlock a short recall question here."}
							</p>
						)}
					</section>
					{connection ? (
						<section>
							<Ink index={1} />
							<h2>Between books</h2>
							<p>{connection.reason}</p>
							<p>
								<a onClick={openLink} href={"#/read/" + connection.source.id}>
									{connection.source.title}
								</a>{" "}
								→ <i>{connection.story.title}</i>
							</p>
							<a onClick={openLink} href={"#/read/" + connection.story.id}>
								Explore the connection <ArrowRight />
							</a>
						</section>
					) : (
						highlight && (
							<section>
								<Ink index={1} />
								<h2>{upcoming ? "Coming up" : "Another pick"}</h2>
								<p>
									<i>{highlight.title}</i> by {highlight.author}
								</p>
								<a onClick={openLink} href={"#/book/" + highlight.id}>
									Preview book <ArrowRight />
								</a>
							</section>
						)
					)}
				</div>
			</div>
			{review && <Review story={review} close={() => ask(undefined)} />}
		</div>
	);
}
