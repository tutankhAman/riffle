import { BookCheck, Check } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { openLink } from "../navigation";
import { calendarDay, friends, self, sharedDays, todayIndex } from "./model";
import { JournalDialog } from "./JournalDialog";
import { Stamp } from "./profiles/Stamp";
import type { JournalProps } from "./types";
import { useSave } from "./useSave";
import "./log.css";

export function ReadingLog(props: JournalProps) {
	const [open, show] = useState(false);
	const recorded = props.journal.todayMinutes;
	return (
		<>
			<button
				className="friends-link journal-log"
				type="button"
				aria-haspopup="dialog"
				onClick={() => show(true)}
			>
				{recorded ? (
					<Check aria-hidden="true" />
				) : (
					<BookCheck aria-hidden="true" />
				)}
				{recorded
					? recorded + (props.journal.live ? " min logged" : " min today")
					: "Log reading"}
			</button>
			{open && (
				<Entry
					key={props.journal.live?.date}
					{...props}
					close={() => show(false)}
				/>
			)}
		</>
	);
}

function Entry({
	journal,
	dispatch,
	close,
}: JournalProps & { close: () => void }) {
	const recorded = journal.todayMinutes;
	const [entry, edit] = useState(String(recorded || 15));
	const [completed, celebrate] = useState<string[]>([]);
	const { save, saving, failed } = useSave(dispatch);
	const reward = useRef<HTMLAnchorElement>(null);
	const date = calendarDay(journal).toLocaleDateString("en", {
		weekday: "long",
		month: "short",
		day: "numeric",
	});
	useLayoutEffect(() => {
		if (completed.length) reward.current?.focus();
	}, [completed]);
	async function log(minutes: number) {
		const today = todayIndex(journal);
		const first = minutes > 0 && !self(journal).days[today];
		const reached = first
			? friends(journal).filter(
					(reader) =>
						reader.days[today] &&
						journal.goals[reader.id] === sharedDays(reader, journal) + 1,
				)
			: [];
		if (!(await save({ type: "log", minutes }))) return;
		if (!reached.length) close();
		else celebrate(reached.map((r) => r.name.split(" ")[0] ?? r.name));
	}
	return (
		<JournalDialog
			title={
				completed.length
					? "Goal reached!"
					: recorded
						? "Edit today’s reading"
						: "Log today’s reading"
			}
			onClose={close}
		>
			{completed.length ? (
				<div className="journal-success" role="status">
					<Stamp name="cup" />
					<h3>
						You and {new Intl.ListFormat("en").format(completed)} reached{" "}
						{completed.length === 1 ? "your shared goal" : "your shared goals"}.
					</h3>
					<p>
						{journal.sharing.leaderboard
							? "Today counts toward your streak and your weekly rank."
							: "Today counts toward your streak."}
					</p>
					<a
						className="friends-primary"
						ref={reward}
						href="/friends/achievements"
						onClick={openLink}
					>
						See reading stamps
					</a>
					<button type="button" className="friends-link" onClick={close}>
						Done
					</button>
				</div>
			) : (
				<form
					className="journal-log-form"
					onSubmit={(event) => {
						event.preventDefault();
						void log(Number(entry));
					}}
				>
					<label>
						{journal.live ? "Extra minutes for " : "Total minutes for "}
						{date}
						<input
							value={entry}
							onChange={(event) => edit(event.currentTarget.value)}
							type="number"
							inputMode="numeric"
							min={1}
							max={1440}
							required
							disabled={saving}
						/>
					</label>
					<div>
						{[5, 15, 30, 60].map((value) => (
							<button
								type="button"
								key={value}
								aria-pressed={Number(entry) === value}
								onClick={() => edit(String(value))}
								disabled={saving}
							>
								{value} min
							</button>
						))}
					</div>
					<p>
						{journal.live
							? "Riffle already counts in-app reading. Enter your total time reading elsewhere today. This replaces any minutes you logged manually."
							: "This updates the sample week only. Your Riffle reading history stays private."}
					</p>
					{failed && (
						<p role="alert">
							Couldn’t confirm your reading time. Check your connection and try
							again.
						</p>
					)}
					<button type="submit" className="friends-primary" disabled={saving}>
						{saving ? "Saving…" : "Save reading"}
					</button>
					{recorded > 0 && (
						<button
							type="button"
							className="friends-link"
							onClick={() => log(0)}
							disabled={saving}
						>
							Remove today’s entry
						</button>
					)}
				</form>
			)}
		</JournalDialog>
	);
}
