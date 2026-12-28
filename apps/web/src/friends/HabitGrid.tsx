import { Check, Flame } from "lucide-react";
import { useJournalView } from "./view";
import { openLink } from "../navigation";
import { ReadingLog } from "./ReadingLog";
import { self, streak, week, todayIndex, weekRange } from "./model";
import type { JournalProps, Reader } from "./types";
import { Avatar } from "./ui";
import "./overview.css";
const weekdays = [
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
	"Sunday",
];

export function HabitGrid({
	group,
	journal,
	dispatch,
}: { group: Reader[] } & JournalProps) {
	const [all, expand] = useJournalView("expanded", false);
	const today = todayIndex(journal) % 7;
	const rows = [self(journal), ...(all ? group : group.slice(0, 4))];
	return (
		<section className="friends-panel habit-grid">
			<div className="friends-row">
				<div>
					<h2>
						<span>Reading this week</span>
						<span>This week</span>
					</h2>
					<span>{weekRange(journal)}</span>
				</div>
				<ReadingLog journal={journal} dispatch={dispatch} />
			</div>
			<div className="habit-line habit-head" aria-hidden="true">
				<span>Reader</span>
				{weekdays.map((day, index) => (
					<span key={day} data-today={index === today}>
						{day[0]}
					</span>
				))}
			</div>
			{rows.map((reader) => {
				const run = streak(reader, journal);
				return (
					<a
						key={reader.id}
						className="habit-line"
						href={"/friends/reader/" + reader.id}
						onClick={openLink}
					>
						<span className="habit-reader">
							<Avatar reader={reader} size={38} />
							<span>
								<strong>{reader.name.split(" ")[0]}</strong>
								<small>
									{run > 0 && <Flame aria-hidden="true" />}
									{run > 0 ? run + "-day streak" : "No streak"}
								</small>
							</span>
						</span>
						{week(reader).map((value, i) => (
							<span
								key={i}
								className="habit-check"
								data-active={value > 0}
								data-next={i > today}
							>
								{value > 0 && <Check aria-hidden="true" />}
								<span className="sr-only">
									{weekdays[i]}{" "}
									{value ? "read" : i > today ? "upcoming" : "no activity"}
								</span>
							</span>
						))}
					</a>
				);
			})}
			{group.length > 4 && (
				<button
					className="friends-link"
					type="button"
					aria-expanded={all}
					onClick={() => expand(!all)}
				>
					{all ? "Show fewer" : "Show all " + group.length + " friends"}
				</button>
			)}
		</section>
	);
}
