import {
	ArrowRight,
	ChevronLeft,
	ChevronRight,
	UsersRound,
} from "lucide-react";
import { useJournalView } from "./view";
import { openLink } from "../navigation";
import { goalSummary } from "./profiles/goal";
import { HabitGrid } from "./HabitGrid";
import { TopReaders } from "./Leaderboard";
import {
	friends,
	self,
	sharingFor,
	sharedDays,
	streak,
	todayIndex,
} from "./model";
import type { Journal, JournalProps, Reader } from "./types";
import { Avatar, BookCover, Cheer, ProgressRing } from "./ui";
import "./overview.css";

function SharedGoal({ journal, group }: { journal: Journal; group: Reader[] }) {
	const pairs = group.filter((r) => journal.goals[r.id]);
	const [selected, select] = useJournalView("partner", "");
	const partner = pairs.find((r) => r.id === selected) ?? pairs[0];
	const goal = partner && journal.goals[partner.id];
	if (!partner || !goal)
		return (
			<section className="journal-goal">
				<UsersRound aria-hidden="true" />
				<h2>Read together</h2>
				<p>Pick a friend and set a goal for the week.</p>
				<a
					href={
						group.length === 1 && group[0]
							? "/friends/streak/" + group[0].id
							: "/friends/people"
					}
					onClick={openLink}
					className="friends-link"
				>
					{group.length === 1 ? "Set a shared goal" : "Choose a friend"}{" "}
					<ArrowRight />
				</a>
			</section>
		);
	const count = sharedDays(partner, journal);
	const index = pairs.indexOf(partner);
	function cycle(direction: number) {
		const next = pairs[(index + direction + pairs.length) % pairs.length];
		if (next) select(next.id);
	}
	return (
		<section className="journal-goal" aria-label="Shared goals">
			<div className="friends-row">
				<span className="friends-kicker">Shared goal</span>
				{pairs.length > 1 && (
					<div className="goal-cycle">
						<button
							type="button"
							onClick={() => cycle(-1)}
							aria-label="Previous shared goal"
						>
							<ChevronLeft />
						</button>
						<span>
							{index + 1} of {pairs.length}
						</span>
						<button
							type="button"
							onClick={() => cycle(1)}
							aria-label="Next shared goal"
						>
							<ChevronRight />
						</button>
					</div>
				)}
			</div>
			<a
				className="goal-target"
				href={"/friends/streak/" + partner.id}
				onClick={openLink}
				aria-live="polite"
			>
				<div>
					<div className="goal-pair">
						<Avatar reader={self(journal)} size={42} />
						<Avatar reader={partner} size={42} />
					</div>
					<h2>You & {partner.name.split(" ")[0]}</h2>
					<p>{goalSummary(partner, journal)}</p>
					<span>
						View shared goal <ArrowRight aria-hidden="true" />
					</span>
				</div>
				<ProgressRing value={count} total={goal} size={110} />
			</a>
		</section>
	);
}

function Nightstands({
	group,
	journal,
}: {
	group: Reader[];
	journal: Journal;
}) {
	const reading = group
		.filter((r) => r.current && sharingFor(r, journal).books)
		.slice(0, 3);
	if (!reading.length) return null;
	return (
		<section className="friends-panel journal-shelf">
			<h2>Currently reading</h2>
			<div>
				{reading.map(
					(r) =>
						r.current && (
							<a
								href={"/friends/reader/" + r.id}
								onClick={openLink}
								key={r.id}
								data-return-focus={"book-" + r.id}
								aria-label={r.name + " is reading " + r.current}
							>
								<BookCover title={r.current} />
								<span>
									<Avatar reader={r} size={22} />
									{r.name.split(" ")[0]}
								</span>
							</a>
						),
				)}
			</div>
		</section>
	);
}

function activityText(reader: Reader, journal: Journal) {
	const count = streak(reader, journal);
	if (count > 1) return "reached a " + count + "-day streak.";
	if (!sharingFor(reader, journal).time) return "read today.";
	const minutes = reader.days[todayIndex(journal)];
	return "read for " + minutes + (minutes === 1 ? " minute." : " minutes.");
}

function Activity({ group, ...props }: JournalProps & { group: Reader[] }) {
	const { journal } = props;
	const today = group.filter((r) => r.days[todayIndex(journal)]).slice(0, 3);
	const messages = group.flatMap((reader) => {
		const items = [];
		if (journal.cheersReceived?.includes(reader.id))
			items.push("cheered you on");
		if (
			journal.sharing.reminders &&
			journal.remindersReceived?.includes(reader.id)
		)
			items.push("sent a reading reminder");
		return items.length ? [{ reader, text: items.join(" and ") + "." }] : [];
	});
	if (!today.length && !messages.length) return null;
	return (
		<section className="friends-panel journal-activity">
			<h2>Today’s activity</h2>
			{messages.map(({ reader, text }) => (
				<div key={"message-" + reader.id} className="friends-row">
					<a
						data-return-focus={"message-" + reader.id}
						onClick={openLink}
						href={"/friends/reader/" + reader.id}
					>
						<Avatar reader={reader} size={36} />
						<span>
							<strong>{reader.name.split(" ")[0]}</strong> {text}
						</span>
						<ChevronRight aria-hidden="true" />
					</a>
				</div>
			))}
			{today.map((reader) => (
				<div key={reader.id} className="friends-row">
					<a
						data-return-focus={"activity-" + reader.id}
						onClick={openLink}
						href={"/friends/reader/" + reader.id}
					>
						<Avatar reader={reader} size={36} />
						<span>
							<strong>{reader.name.split(" ")[0]}</strong>{" "}
							{activityText(reader, journal)}
						</span>
					</a>
					<Cheer {...props} reader={reader} />
				</div>
			))}
		</section>
	);
}

export function Overview(props: JournalProps) {
	const group = friends(props.journal);
	if (!group.length) {
		const { journal } = props;
		return (
			<div className="friends-stack">
				<section className="journal-goal">
					<UsersRound aria-hidden="true" />
					<h2>Find your first reading partner</h2>
					<p>
						Look up a reader or share an invitation to start a goal together.
					</p>
					<a className="friends-link" href="/friends/people" onClick={openLink}>
						Find readers <ArrowRight />
					</a>
				</section>
				{journal.live && (
					<div className="journal-columns">
						<HabitGrid group={group} {...props} />
						<section className="friends-panel journal-start">
							<div className="friends-row">
								<Avatar reader={self(journal)} />
								<div>
									<h3>Your reader profile</h3>
									<p>@{self(journal).handle}</p>
								</div>
							</div>
							<p>
								Friends can see your reading days and streak. You choose whether
								to share book titles and time spent reading.
							</p>
							<a
								href="/friends/reader/you"
								onClick={openLink}
								className="friends-link"
							>
								Preview my profile <ChevronRight />
							</a>
						</section>
					</div>
				)}
			</div>
		);
	}
	return (
		<div className="journal-columns">
			<div className="friends-stack">
				<SharedGoal journal={props.journal} group={group} />
				<HabitGrid group={group} {...props} />
			</div>
			<div className="friends-stack">
				<TopReaders journal={props.journal} />
				<Nightstands group={group} journal={props.journal} />
				<Activity group={group} {...props} />
			</div>
		</div>
	);
}
