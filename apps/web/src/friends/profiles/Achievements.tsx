import { Check, LockKeyhole, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { openLink } from "../../navigation";
import { friends } from "../model";
import {
	type Journal,
	type JournalProps,
	type StampName,
	stampNames,
} from "../types";
import { Stamp } from "./Stamp";
import "./stamps.css";

type Milestone = {
	title: string;
	criterion: string;
	action?: { href: string; label: string };
};

function collection(journal: Journal) {
	const partner = friends(journal).find((reader) => journal.goals[reader.id]);
	const milestones: Record<StampName, Milestone> = {
		dawn: {
			title: "First light",
			criterion: "Start your first reading day.",
			action: { href: "/friends", label: "See this week" },
		},
		stack: {
			title: "A little library",
			criterion: "Finish three books.",
			action: { href: "/library", label: "Open library" },
		},
		sprout: {
			title: "Growing together",
			criterion: "Read on three of the same days as a friend in one week.",
			action: { href: "/friends", label: "See this week" },
		},
		cheer: {
			title: "Cheering section",
			criterion: "Send a cheer to a friend.",
			action: { href: "/friends/people", label: "Find a friend" },
		},
		letter: {
			title: "Open invitation",
			criterion: "Welcome a new reader through your invitation link.",
			action: { href: "/friends/invite", label: "Invite a reader" },
		},
		cup: {
			title: "On target",
			criterion: "Reach a shared reading goal with a friend.",
			action: partner
				? { href: "/friends/streak/" + partner.id, label: "See shared goal" }
				: { href: "/friends/people", label: "Find a partner" },
		},
	};
	return stampNames.map((stamp) => ({
		stamp,
		...milestones[stamp],
		collected: journal.earned.includes(stamp),
	}));
}

export function Achievements({ journal }: JournalProps) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [selected, select] = useState<StampName>();
	const stamps = collection(journal);
	const count = stamps.filter((s) => s.collected).length;
	const current = stamps.find((s) => s.stamp === selected);
	useLayoutEffect(() => {
		if (selected) dialog.current?.showModal();
	}, [selected]);
	return (
		<section className="stamp-album">
			<div className="friends-row">
				<h2>Reading stamps</h2>
				<span aria-live="polite">
					{count} of {stamps.length} collected
				</span>
			</div>
			<ul>
				{stamps.map(({ stamp, title, collected }) => (
					<li key={stamp}>
						<button
							type="button"
							aria-haspopup="dialog"
							onClick={() => select(stamp)}
							data-collected={collected}
						>
							<Stamp name={stamp} />
							<strong>{title}</strong>
							{collected ? (
								<span>
									<Check /> Collected
								</span>
							) : (
								<span>
									<LockKeyhole /> Locked
								</span>
							)}
						</button>
					</li>
				))}
			</ul>
			{current && (
				<dialog
					ref={dialog}
					aria-labelledby="stamp-title"
					aria-describedby="stamp-criterion"
					closedby="any"
					onClose={() => select(undefined)}
				>
					<button
						type="button"
						className="friends-icon"
						aria-label="Close stamp"
						onClick={() => dialog.current?.close()}
					>
						<X />
					</button>

					<Stamp name={current.stamp} />
					<span className="friends-kicker">
						{current.collected ? "Collected" : "To unlock"}
					</span>
					<h2 id="stamp-title">{current.title}</h2>
					<p id="stamp-criterion">{current.criterion}</p>
					{current.action && !current.collected && (
						<a
							href={current.action.href}
							className="friends-primary"
							onClick={openLink}
						>
							{current.action.label}
						</a>
					)}
				</dialog>
			)}
		</section>
	);
}
