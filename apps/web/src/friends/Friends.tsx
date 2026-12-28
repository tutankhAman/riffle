import { useSave } from "./useSave";
import { Recovery } from "../errors/Recovery";
import { Bell, RotateCcw, UserRoundPlus } from "lucide-react";
import { lazy, useEffect, useState } from "react";
import { resetViews } from "./view";
import { type FriendsRoute, back, goTo, openLink } from "../navigation";
import { account } from "../account/port";
import { friendsDemo } from "../features";
import { readersFor, self } from "./model";
import { useLiveJournal } from "./live";
import "./friends.css";
import { Overview } from "./Overview";
import { Leaderboard } from "./Leaderboard";
import { Invite, Join, People } from "./people";
import { JournalDialog } from "./JournalDialog";
import { SharedStreak } from "./profiles/SharedStreak";
import { Profile } from "./profiles/Profile";
import { Achievements } from "./profiles/Achievements";
import type { JournalProps } from "./types";
import "./shell.css";

const tabs = [
	["overview", "Overview", "Overview"],
	["leaderboard", "Leaderboard", "Leaders"],
	["people", "People", "People"],
	["achievements", "Achievements", "Badges"],
] as const;

function Header({
	section,
	requests,
}: {
	section: FriendsRoute["section"];
	requests: number;
}) {
	const requestLabel =
		requests + (requests === 1 ? " friend request" : " friend requests");
	const bell = (
		<>
			<Bell aria-hidden="true" />
			<span>{requests}</span>
		</>
	);
	const path = "/friends/people?requests";
	return (
		<>
			<header className="friends-row journal-header">
				<h1>Friends</h1>
				<div>
					{requests > 0 &&
						(section === "people" ? (
							<button
								className="friends-icon"
								type="button"
								aria-label={requestLabel}
								onClick={() => goTo(path, true)}
							>
								{bell}
							</button>
						) : (
							<a
								href={path}
								onClick={openLink}
								className="friends-icon"
								aria-label={requestLabel}
							>
								{bell}
							</a>
						))}
					<a
						className="friends-primary"
						href="/friends/invite"
						onClick={openLink}
						aria-haspopup="dialog"
					>
						<UserRoundPlus aria-hidden="true" />
						Invite
					</a>
				</div>
			</header>
			<nav aria-label="Friends" className="journal-nav">
				{tabs.map(([id, label, short]) => (
					<a
						href={id === "overview" ? "/friends" : "/friends/" + id}
						key={id}
						onClick={openLink}
						aria-current={section === id ? "page" : undefined}
					>
						<span>{label}</span>
						<span>{short}</span>
					</a>
				))}
			</nav>
		</>
	);
}

function PreviewNote({ dispatch }: Pick<JournalProps, "dispatch">) {
	const { save, saving, failed } = useSave(dispatch);
	const [reset, confirmReset] = useState(false);
	return (
		<footer className="friends-row journal-preview">
			<span>Sample week · Changes stay on this device</span>
			<button type="button" onClick={() => confirmReset(true)}>
				<RotateCcw aria-hidden="true" /> Reset demo
			</button>
			{reset && (
				<JournalDialog
					title="Reset the sample week?"
					onClose={() => confirmReset(false)}
				>
					<p>
						This restores the sample friends, goals, stamps, reading log and
						sharing settings. Your own reading history stays unchanged.
					</p>
					{failed && (
						<p role="alert">Couldn’t reset the sample week. Try again.</p>
					)}
					<div className="friends-row">
						<button
							type="button"
							className="friends-secondary"
							onClick={() => confirmReset(false)}
						>
							Cancel
						</button>
						<button
							type="button"
							className="friends-primary"
							disabled={saving}
							onClick={async () => {
								if (!(await save({ type: "reset" }))) return;
								resetViews();
								confirmReset(false);
								goTo("/friends", true);
							}}
						>
							Reset demo
						</button>
					</div>
				</JournalDialog>
			)}
		</footer>
	);
}

type Props = { route: FriendsRoute };
// Keep the build guard next to the dynamic import so the live bundle excludes demo storage.
const Demo =
	import.meta.env?.VITE_RIFFLE_LIVE !== "true" ||
	import.meta.env?.VITE_RIFFLE_FRIENDS === "demo"
		? lazy(() => import("./Preview"))
		: null;
export default function Friends({ route }: Props) {
	if (Demo) return <Demo route={route} />;
	return account?.owner ? (
		<Connected route={route} owner={account.owner} />
	) : null;
}

function Connected({ route, owner }: Props & { owner: string }) {
	const { journal, dispatch, error, refresh } = useLiveJournal(owner);
	if (!journal && error)
		return (
			<Recovery
				title="Friends unavailable"
				message={error}
				retry={{ label: "Refresh", run: () => void refresh() }}
				destination={{ href: "/profile", label: "My profile" }}
			/>
		);
	return (
		<>
			{error && (
				<div className="friends-page">
					<div className="friends-panel friends-row" role="alert">
						{error}
						<button
							type="button"
							className="friends-secondary"
							onClick={() => void refresh()}
						>
							Refresh
						</button>
					</div>
				</div>
			)}
			{journal ? (
				<JournalPage route={route} journal={journal} dispatch={dispatch} />
			) : (
				!error && <p role="status">Loading Friends…</p>
			)}
		</>
	);
}

export function JournalPage({
	route,
	journal,
	dispatch,
	storageError,
}: Props & JournalProps & { storageError?: boolean }) {
	const props = { journal, dispatch };
	const { section } = route;
	const mine = self(journal);
	const reader =
		"id" in route
			? route.id === mine.id && section === "reader"
				? mine
				: readersFor(journal).find(
						(r) => r.id === route.id && journal.friends.includes(r.id),
					)
			: undefined;
	const title = reader
		? (section === "streak" ? "Shared goal with " : "") + reader.name
		: (tabs.find(([id]) => id === section)?.[1] ??
			("id" in route ? "Reader unavailable" : "Invitation"));
	useEffect(() => {
		document.title =
			(section === "overview" ? "" : title + " · ") + "Friends · Riffle";
	}, [title, section]);
	function page() {
		switch (section) {
			case "people":
				return <People {...props} />;
			case "join":
				return (
					<Join {...props} {...(route.token ? { token: route.token } : {})} />
				);
			case "invite":
			case "overview":
				return <Overview {...props} />;
			case "leaderboard":
				return <Leaderboard journal={journal} />;
			case "achievements":
				return <Achievements {...props} />;
			case "streak":
				if (reader)
					return <SharedStreak key={reader.id} {...props} reader={reader} />;
				break;
			case "reader":
				if (reader)
					return <Profile key={reader.id} {...props} reader={reader} />;
				break;
		}
		return (
			<Recovery
				title="Reader unavailable"
				art="friends"
				message="Only friends can see each other’s reading stats."
				destination={{ href: "/friends", label: "Back to Friends" }}
				secondary={{ href: "/friends/people", label: "Find readers" }}
			/>
		);
	}
	return (
		<div className="friends-page">
			{storageError && (
				<p role="alert">
					Couldn’t load or save the sample week. Changes may only last until you
					refresh.
				</p>
			)}
			{section !== "join" && !("id" in route) && (
				<Header
					section={section === "invite" ? "overview" : section}
					requests={journal.incoming.length}
				/>
			)}
			{page()}
			{section === "invite" && (
				<Invite
					{...props}
					onClose={() =>
						history.state?.riffle ? back() : goTo("/friends", true)
					}
				/>
			)}
			{friendsDemo && section !== "join" && (
				<PreviewNote
					key={"id" in route ? section + route.id : section}
					dispatch={dispatch}
				/>
			)}
		</div>
	);
}
