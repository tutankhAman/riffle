import { ArrowDown, ArrowUp, ChevronRight, Minus, Trophy } from "lucide-react";
import { useJournalView } from "./view";
import { openLink } from "../navigation";
import { self, ranking, week, weekRange } from "./model";
import type { Journal, Reader } from "./types";
import { Avatar } from "./ui";
import "./leaderboard.css";

type Place = ReturnType<typeof ranking>[number];

function days(count: number) {
	return count + (count === 1 ? " day" : " days");
}

function Bookmark({ rank }: { rank: number }) {
	return (
		<span
			className="rank-bookmark"
			data-place={rank}
			aria-label={"Rank " + rank}
		>
			{rank}
		</span>
	);
}

export function TopReaders({ journal }: { journal: Journal }) {
	const winners = ranking(journal)
		.filter((row) => row.rank <= 3 && row.count > 0)
		.slice(0, 3);
	if (!winners.length) return null;
	return (
		<section className="friends-panel top-readers">
			<div className="friends-row">
				<h2>Leaderboard</h2>
				<a
					className="friends-link"
					onClick={openLink}
					href="/friends/leaderboard"
				>
					View all <ChevronRight aria-hidden="true" />
				</a>
			</div>
			{winners.map(({ reader, rank, count }) => (
				<a
					className="rank-preview"
					data-return-focus={"preview-" + reader.id}
					href={"/friends/reader/" + reader.id}
					onClick={openLink}
					key={reader.id}
				>
					<Bookmark rank={rank} />
					<Avatar reader={reader} size={35} />
					<span>{reader.name}</span>
					<strong>{days(count)}</strong>
				</a>
			))}
		</section>
	);
}

function Podium({ leaders }: { leaders: Place[] }) {
	return (
		<div className="rank-podium">
			{leaders.map(({ reader, rank, count }) => (
				<a
					className="rank-winner"
					data-return-focus={"winner-" + reader.id}
					data-place={rank}
					key={reader.id}
					href={"/friends/reader/" + reader.id}
					onClick={openLink}
				>
					<div className="winner-portrait">
						{rank === 1 && <Trophy aria-hidden="true" />}
						<Avatar reader={reader} size={rank === 1 ? 88 : 72} />
						<Bookmark rank={rank} />
					</div>
					<strong>{reader.name}</strong>
					<span>{days(count)}</span>
				</a>
			))}
		</div>
	);
}

function Movement({ change }: { change: number }) {
	const Arrow = change > 0 ? ArrowUp : change < 0 ? ArrowDown : Minus;
	return (
		<span
			className="rank-change"
			data-direction={Math.sign(change)}
			aria-label={
				change
					? "Moved " + (change > 0 ? "up " : "down ") + Math.abs(change)
					: "Unchanged"
			}
		>
			<Arrow aria-hidden="true" />
			{change !== 0 && Math.abs(change)}
		</span>
	);
}

function ReadingDays({
	reader,
	previous,
}: {
	reader: Reader;
	previous: boolean;
}) {
	return (
		<span className="rank-days" aria-hidden="true">
			{week(reader, previous).map((value, index) => (
				<i key={index} data-read={value > 0} />
			))}
		</span>
	);
}

export function Leaderboard({ journal }: { journal: Journal }) {
	const [previous, setPrevious] = useJournalView("previous", false);
	const rows = ranking(journal, previous);
	const past = new Map(
		ranking(journal, true).map(({ reader, rank }) => [reader.id, rank]),
	);
	const leaders = rows.filter((row) => row.rank <= 3 && row.count > 0);
	const viewer = self(journal);
	return (
		<div className="friends-stack standings">
			<div className="friends-row rank-heading">
				<div>
					<h2>Days read</h2>
					<p>
						{weekRange(journal, previous)} · One point per reading day. Ties
						share a rank.
					</p>
				</div>
				<div role="group" aria-label="Leaderboard week" className="rank-period">
					<button
						type="button"
						aria-pressed={!previous}
						onClick={() => setPrevious(false)}
					>
						This week
					</button>
					<button
						type="button"
						aria-pressed={previous}
						onClick={() => setPrevious(true)}
					>
						Last week
					</button>
				</div>
			</div>
			{!journal.sharing.leaderboard && (
				<div className="rank-off">
					You’re hidden from the leaderboard.{" "}
					<a
						className="friends-link"
						href="/friends/people?sharing"
						onClick={openLink}
					>
						Manage sharing <ChevronRight />
					</a>
				</div>
			)}
			{!journal.friends.length ? (
				<div className="friends-panel">
					<h3>Start your first leaderboard</h3>
					<p>Invite a friend to compare reading days each week.</p>
					<a className="friends-link" href="/friends/invite" onClick={openLink}>
						Invite a friend <ChevronRight />
					</a>
				</div>
			) : !rows.length ? (
				<div className="friends-panel">
					<h3>No readers on the leaderboard</h3>
					<p>Only readers who choose to join appear here.</p>
				</div>
			) : !leaders.length ? (
				<div className="friends-panel">
					<h3>
						{previous ? "No reading days last week" : "No reading days yet"}
					</h3>
					<p>
						{previous
							? "Select this week to see current progress."
							: "Read a book or log your first day to get started."}
					</p>
					{!previous && (
						<a href="/friends" onClick={openLink} className="friends-link">
							See this week <ChevronRight />
						</a>
					)}
				</div>
			) : (
				<>
					{leaders.length === 3 && leaders[1]?.rank === 2 && (
						<Podium leaders={leaders} />
					)}
					<section className="rank-list" aria-label="Weekly standings">
						<div className="rank-line rank-labels" aria-hidden="true">
							<span>Rank</span>
							<span>Reader</span>
							<span className="rank-days">
								{["M", "T", "W", "T", "F", "S", "S"].map((day, i) => (
									<span key={i}>{day}</span>
								))}
							</span>
							<span>Days</span>
							{!previous && <span>Change</span>}
						</div>
						{rows.map(({ reader, rank, count }) => (
							<a
								className="rank-line"
								data-me={reader.id === viewer.id}
								href={"/friends/reader/" + reader.id}
								onClick={openLink}
								key={reader.id}
							>
								<span className="rank-number">{rank}</span>
								<span className="rank-name">
									<Avatar reader={reader} size={38} />
									{reader.name}
								</span>
								<ReadingDays reader={reader} previous={previous} />
								<strong>{count}</strong>
								{!previous && (
									<Movement change={(past.get(reader.id) ?? rank) - rank} />
								)}
							</a>
						))}
					</section>
				</>
			)}
		</div>
	);
}
