import {
	ArrowLeft,
	Bell,
	BookHeart,
	Check,
	ChevronRight,
	Flame,
	Pencil,
} from "lucide-react";
import { useState } from "react";
import { openLink } from "../../navigation";
import { PicoMark } from "../../pico/PicoMark";
import "../../pico/pico.css";
import { HabitGrid } from "../HabitGrid";
import {
	self,
	sharedDays,
	sharedStreak,
	sharingFor,
	todayIndex,
	week,
} from "../model";
import { JournalDialog } from "../JournalDialog";
import type { ReaderProps } from "../types";
import { Avatar, Cheer, ProgressRing } from "../ui";
import { useSave } from "../useSave";
import { Stamp } from "./Stamp";
import { goalSummary, maxSharedDays } from "./goal";
import "./streak.css";

const spines = [
	[81, "#efb261"],
	[105, "#81b297"],
	[92, "#b2a0d8"],
	[99, "#dd8d74"],
	[78, "#659ca8"],
	[104, "#deb268"],
	[89, "#ac9ec9"],
] as const;

function Shelf({
	readings,
	reached,
}: {
	readings: boolean[];
	reached: boolean;
}) {
	return (
		<div className="shared-shelf" aria-hidden="true">
			<svg
				viewBox="0 0 330 143"
				stroke="#684f42"
				fill="none"
				strokeLinejoin="round"
			>
				{spines.map(([height, color], i) => (
					<g
						key={i}
						transform={
							"translate(" + (13 + i * 25) + " " + (122 - height) + ")"
						}
					>
						{readings[i] ? (
							<g className="shared-book">
								<rect width="23" height={height} rx="3" fill={color} />
								<path d={"M0 9H23M0 14H23M0 " + (height - 10) + "h23"} />
								<rect
									x="6"
									y="24"
									width="11"
									height="27"
									rx="2"
									fill="#fff2ce"
								/>
								<path d="M11.5 29v17" opacity=".55" />
							</g>
						) : (
							<rect
								width="23"
								height={height}
								rx="4"
								stroke="#b5abc7"
								strokeDasharray="4 4"
							/>
						)}
					</g>
				))}
				<path d="M14 125h302v9H14z" fill="#c99776" />
				<rect x="4" y="122" width="322" height="8" rx="3" fill="#f0cb9f" />
			</svg>
			<div>
				<PicoMark pose={reached ? "eureka" : "scholar"} />
			</div>
		</div>
	);
}

function GoalEditor({
	reader,
	journal,
	dispatch,
	close,
}: ReaderProps & { close: () => void }) {
	const goal = journal.goals[reader.id];
	const limit = maxSharedDays(reader, journal);
	const [target, choose] = useState(
		goal ?? Math.min(limit, Math.max(3, sharedDays(reader, journal) + 1)),
	);
	const [ending, confirm] = useState(false);
	const { save, saving, failed } = useSave(dispatch);
	async function changeGoal(days: number) {
		if (await save({ type: "goal", id: reader.id, days })) close();
	}
	const error = failed && (
		<p role="alert">
			Couldn’t confirm this change. Check your connection and try again.
		</p>
	);
	if (ending)
		return (
			<JournalDialog key="end" title="End this goal?" onClose={close}>
				<p>You’ll still see your shared streak and past reading days.</p>
				{error}
				<div className="friends-row">
					<button type="button" className="friends-secondary" onClick={close}>
						Cancel
					</button>
					<button
						type="button"
						className="friends-primary"
						disabled={saving}
						onClick={() => changeGoal(0)}
					>
						End goal
					</button>
				</div>
			</JournalDialog>
		);
	return (
		<JournalDialog
			title={goal ? "Edit shared goal" : "Set a shared goal"}
			onClose={close}
		>
			<p>
				Choose how many days a week you and {reader.name.split(" ")[0]} want to
				read. You can each pick your own book.
			</p>
			<div
				className="shared-picker"
				role="radiogroup"
				aria-label="Days per week"
			>
				{[1, 2, 3, 4, 5, 6, 7].map((n) => (
					<label key={n}>
						<input
							type="radio"
							name="goal-days"
							aria-label={n + (n === 1 ? " day" : " days")}
							checked={n === target}
							disabled={saving}
							onChange={() => choose(n)}
						/>
						{n}
					</label>
				))}
			</div>
			<p aria-live="polite">
				{target > limit
					? "You can reach " +
						limit +
						(limit === 1 ? " shared day" : " shared days") +
						" by Sunday. Pick a smaller goal to finish this week."
					: "Days you both read earlier this week count toward the goal."}
			</p>
			{error}
			<button
				type="button"
				className="friends-primary"
				disabled={saving}
				onClick={() => changeGoal(target)}
			>
				Save goal
			</button>
			{goal && (
				<button
					type="button"
					className="friends-link"
					disabled={saving}
					onClick={() => confirm(true)}
				>
					End goal
				</button>
			)}
		</JournalDialog>
	);
}

function Goal(props: ReaderProps) {
	const { journal, reader, dispatch } = props;
	const [editing, edit] = useState(false);
	const goal = journal.goals[reader.id];
	const count = sharedDays(reader, journal);
	const { save, saving } = useSave(dispatch);
	const canRemind =
		goal &&
		count < goal &&
		!reader.days[todayIndex(journal)] &&
		sharingFor(reader, journal).reminders;
	const reminded = journal.reminded.includes(reader.id);
	return (
		<section className="friends-panel shared-goal">
			<div className="friends-row">
				<h2>Shared goal</h2>
				{goal && (
					<button
						className="friends-link"
						type="button"
						aria-haspopup="dialog"
						onClick={() => edit(true)}
					>
						<Pencil /> Edit goal
					</button>
				)}
			</div>
			<div className="shared-pair">
				<Avatar reader={self(journal)} size={52} />
				{goal ? (
					<ProgressRing value={count} total={goal} size={86} />
				) : (
					<BookHeart />
				)}
				<Avatar reader={reader} size={52} />
			</div>
			<p role="status">{goalSummary(reader, journal)}</p>
			{canRemind && (
				<button
					type="button"
					className="friends-secondary"
					disabled={reminded || saving}
					aria-live="polite"
					onClick={() => save({ type: "remind", id: reader.id })}
				>
					{reminded ? (
						<>
							<Check /> Reminder sent
						</>
					) : (
						<>
							<Bell /> Send reminder
						</>
					)}
				</button>
			)}
			{!goal && (
				<button
					className="friends-primary"
					type="button"
					aria-haspopup="dialog"
					onClick={() => edit(true)}
				>
					Set a goal
				</button>
			)}
			{editing && <GoalEditor {...props} close={() => edit(false)} />}
		</section>
	);
}

export function SharedStreak(props: ReaderProps) {
	const { reader, journal, dispatch } = props;
	const name = reader.name.split(" ")[0];
	const run = sharedStreak(reader, journal);
	const mine = week(self(journal));
	const both = week(reader).map((minutes, i) => !!(minutes && mine[i]));
	const count = sharedDays(reader, journal);
	const goal = journal.goals[reader.id];
	const reached = goal !== undefined && count >= goal;
	const cheered = journal.cheered.includes(reader.id);
	const today = todayIndex(journal) % 7;
	let status = "There’s still time to read together today.";
	if (both[today]) status = "You both read today.";
	else if (reader.days[todayIndex(journal)])
		status = name + " read today. Your turn!";
	else if (mine[today]) status = "You’ve read today.";
	return (
		<div className="friends-stack">
			<div className="friends-row">
				<a className="friends-link" href="/friends" onClick={openLink}>
					<ArrowLeft /> Friends
				</a>
				<Cheer {...props} />
			</div>
			<section className="shared-banner">
				<div>
					<h1>You & {name}</h1>
					<strong>
						<Flame />
						{run ? run + "-day shared streak" : "Start a shared streak"}
					</strong>
					<p>{status}</p>
				</div>
				<Shelf readings={both} reached={reached} />
			</section>
			<div className="shared-columns">
				<HabitGrid group={[reader]} journal={journal} dispatch={dispatch} />
				<Goal key={reader.id} {...props} />
			</div>
			{(count >= 3 || reached || cheered) && (
				<a
					className="shared-stamps"
					href="/friends/achievements"
					onClick={openLink}
				>
					<span>
						{count >= 3 && <Stamp name="sprout" />}
						{cheered && <Stamp name="cheer" />}
						{reached && <Stamp name="cup" />}
					</span>
					Stamps with {name}
					<ChevronRight />
				</a>
			)}
		</div>
	);
}
