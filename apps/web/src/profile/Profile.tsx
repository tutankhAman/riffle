import tabby from "../account/stretching-tabby.webp";
import portraits from "../friends/readers.webp";
import { friendsEnabled, friendsDemo } from "../features";
import readingFriends from "../account/reading-friends.webp";
import type { SocialProfile } from "./useSocialProfile";

import { calendar, duration } from "./calendar";
import "./profile.css";
import {
	UsersRound,
	Pencil,
	Settings2,
	ChartNoAxesColumn,
	Check,
	Flame,
	Trophy,
	Award,
	UserRoundPlus,
	ChevronRight,
	ArrowUpRight,
} from "lucide-react";
import { live, account } from "../account/port";
import { lazy, Suspense, useEffect, useState } from "react";
import { type Story } from "@riffle/core/catalog";
import { openLink, goTo, useRoutePath } from "../navigation";
import { uniqueBooks, ConfirmErase } from "../library/Library";
import { metrics, dayKey, summary } from "@riffle/core/library";
import { useSession, switchReader } from "../library/session";

export const ReadingSettings = lazy(() =>
	import("../reader/Preferences").then((m) => ({
		default: m.ProfileReadingSettings,
	})),
);
const EditProfile = lazy(() => import("../account/EditProfile"));
const CloudAccount = lazy(() => import("../account/Account"));
function Account() {
	const { owner } = useSession();
	const [consent, setConsent] = useState(false);
	if (owner === "preview")
		return (
			<button
				type="button"
				className="pill"
				onClick={() => switchReader("guest")}
			>
				Sign out of test account
			</button>
		);
	if (!consent)
		return (
			<button type="button" className="pill" onClick={() => setConsent(true)}>
				Preview a test account
			</button>
		);
	return (
		<div className="sample">
			<strong>Local test account · No cloud sync</strong>
			<p>
				Move your guest history and saves to this account? Merging clears the
				guest copy. Choose which preferences and positions to keep if both
				exist.
			</p>
			<div className="actions">
				<button
					className="pill"
					type="button"
					onClick={() => switchReader("preview", "guest")}
				>
					Merge · Keep guest choices
				</button>
				<button
					className="pill"
					type="button"
					onClick={() => switchReader("preview", "preview")}
				>
					Merge · Keep account choices
				</button>
				<button
					className="pill"
					type="button"
					onClick={() => switchReader("preview")}
				>
					Keep separate
				</button>
				<button
					className="pill"
					type="button"
					onClick={() => setConsent(false)}
				>
					Cancel
				</button>
			</div>
		</div>
	);
}
function useImageFailure() {
	const [failed, setFailed] = useState<string>();
	useEffect(() => {
		if (!failed) return;
		const retry = () => setFailed(undefined);
		window.addEventListener("online", retry);
		return () => window.removeEventListener("online", retry);
	}, [failed]);
	return [failed, setFailed] as const;
}

function FriendsPanel({
	social,
	guest,
}: {
	social: SocialProfile | undefined;
	guest: boolean;
}) {
	const [failed, setFailed] = useImageFailure();
	const requests = social?.incoming ?? 0;
	const showLinks = !guest || friendsDemo;
	return (
		<section className="circle-panel" aria-label="Reading friends">
			<a
				href="/friends"
				onClick={openLink}
				aria-label="Friends"
				className="circle-main"
			>
				{failed ? (
					<UsersRound className="circle-fallback" aria-hidden="true" />
				) : (
					<img
						src={readingFriends}
						alt=""
						width="76"
						height="76"
						onError={() => setFailed(readingFriends)}
					/>
				)}
				<span>
					<strong>Friends</strong>
					<small>
						{guest && !friendsDemo
							? "Read together and compare streaks"
							: social?.count
								? social.count +
									(social.count === 1 ? " friend" : " friends") +
									" · See activity"
								: "Find readers and share goals"}
					</small>
				</span>
				<ChevronRight aria-hidden="true" />
			</a>
			{requests > 0 && (
				<a
					className="circle-requests"
					href="/friends/people?requests"
					onClick={openLink}
				>
					<UserRoundPlus aria-hidden="true" />
					{requests} friend {requests === 1 ? "request" : "requests"}
					<span className="request-dot" aria-hidden="true" />
					<ChevronRight aria-hidden="true" />
				</a>
			)}
			{showLinks && (
				<div className="circle-links">
					<a href="/friends/people" onClick={openLink}>
						<UserRoundPlus aria-hidden="true" />
						Add friends
					</a>
					<a href="/friends/leaderboard" onClick={openLink}>
						<Trophy aria-hidden="true" />
						Leaderboard
					</a>
					<a href="/friends/achievements" onClick={openLink}>
						<Award aria-hidden="true" />
						Achievements
					</a>
				</div>
			)}
		</section>
	);
}
export function Portrait({
	guest,
	photo,
	avatar,
	name,
}: {
	guest: boolean;
	photo: string | null | undefined;
	avatar: number | undefined;
	name: string;
}) {
	const [failed, setFailed] = useImageFailure();
	if (guest)
		return (
			<img
				src={tabby}
				className="journal-mascot"
				width="108"
				height="108"
				alt=""
			/>
		);
	if (photo && photo !== failed)
		return (
			<img
				src={photo}
				onError={() => setFailed(photo)}
				className="journal-photo"
				alt=""
			/>
		);
	return (
		<span
			className="journal-photo"
			aria-hidden="true"
			style={
				avatar === undefined
					? undefined
					: {
							backgroundImage: "url(" + portraits + ")",
							backgroundPosition:
								((avatar % 4) * 100) / 3 +
								"% " +
								(Math.floor(avatar / 4) * 100) / 3 +
								"%",
						}
			}
		>
			{avatar === undefined ? Array.from(name)[0]?.toUpperCase() : null}
		</span>
	);
}

function jump(id: string) {
	const target = document.getElementById(id);
	target?.focus({ preventScroll: true });
	target?.scrollIntoView({ block: "start" });
}

function Week({ books }: { books: Story[] }) {
	const { data } = useSession();
	const today = new Date();
	const { days, active, ms } = calendar(today, "Week", data, books);
	const { streak } = summary(data, books, today, 0);
	return (
		<section className="journal-week" aria-label="This week">
			<div className="journal-line">
				<h2>This week</h2>
				{streak > 0 && (
					<span className="journal-flame">
						<Flame aria-hidden="true" />
						{streak}-day streak
					</span>
				)}
			</div>
			<ol>
				{days.map(({ key, date, ms }) => (
					<li
						key={key}
						aria-current={dayKey(today) === key ? "date" : undefined}
						data-read={ms > 0}
						aria-label={
							date.toLocaleDateString("en", {
								weekday: "long",
								month: "long",
								day: "numeric",
							}) + (ms > 0 ? ", " + duration(ms) + " read" : "")
						}
					>
						{date.toLocaleDateString("en", { weekday: "short" })}
						<span>
							{ms > 0 ? <Check aria-hidden="true" /> : date.getDate()}
						</span>
					</li>
				))}
			</ol>
			<div className="journal-caption">
				{active
					? active + " of 7 days read · " + duration(ms)
					: "Read a little today to mark your first day this week."}
			</div>
		</section>
	);
}
export function Profile({
	social,
	stories,
	children,
}: {
	social: SocialProfile | undefined;
	children: React.ReactNode;
	stories: readonly Story[];
}) {
	const { data, owner } = useSession();
	const [editing, edit] = useState(false);
	const editRoute = useRoutePath() === "/profile?edit";

	const books = uniqueBooks(stories).filter(
		(item) => data.history[item.bookId],
	);
	const started = books.filter(
		(item) => metrics(item, data.history[item.bookId]).units > 0,
	);
	const completed = started.filter(
		(item) => data.history[item.bookId]?.completed,
	);
	const guest = owner === "guest";
	const reader = owner === "account" ? account : undefined;
	const name = guest
		? "Guest reader"
		: reader?.name || (owner === "preview" ? "Local test account" : "Reader");
	return (
		<div className="reader-journal">
			<div className="journal-line">
				<h1>Profile</h1>
				<button
					type="button"
					className="journal-gear"
					aria-label="Go to settings"
					onClick={() => jump("profile-settings")}
				>
					<Settings2 aria-hidden="true" />
				</button>
			</div>
			<header className="journal-identity">
				<div className="portrait-wrap">
					<Portrait
						guest={guest}
						name={name}
						photo={reader?.image}
						avatar={social?.avatar}
					/>
					{reader && (
						<button
							type="button"
							className="portrait-edit"
							aria-label="Edit profile"
							title="Edit profile"
							onClick={() => edit(true)}
						>
							<Pencil aria-hidden="true" />
						</button>
					)}
				</div>
				<div>
					<h2>{name}</h2>
					<div className="journal-meta">
						{guest
							? "Reading on this device"
							: social
								? "@" + social.handle
								: reader
									? "Riffle account"
									: "On this device"}
					</div>
					{guest && live && (
						<a className="journal-login" href="/login" onClick={openLink}>
							Log in or sign up <ArrowUpRight aria-hidden="true" />
						</a>
					)}
					{social ? (
						<a
							className="journal-preview-link"
							href="/friends/reader/you"
							onClick={openLink}
						>
							View as a friend <ArrowUpRight aria-hidden="true" />
						</a>
					) : (
						reader && (
							<button
								type="button"
								className="journal-preview-link"
								onClick={() => jump("account-heading")}
							>
								Manage account
							</button>
						)
					)}
				</div>
			</header>
			{reader && (editing || editRoute) && (
				<Suspense fallback={<span role="status">Opening editor…</span>}>
					<EditProfile
						key={reader.owner}
						social={social}
						close={() => {
							edit(false);
							if (editRoute) goTo("/profile", true);
						}}
					/>
				</Suspense>
			)}
			{friendsEnabled && <FriendsPanel social={social} guest={guest} />}
			<Week books={books} />
			<div className="stats">
				{[
					[books.length, "Discovered"],
					[started.length, "Started"],
					[completed.length, "Completed"],
					[
						stories.filter((story) => data.saved.includes(story.id)).length,
						"Saved ideas",
					],
				].map(([value, label]) => (
					<div key={label}>
						<strong>{value}</strong>
						{label}
					</div>
				))}
			</div>
			<a className="setting" href="/stats" onClick={openLink}>
				<ChartNoAxesColumn aria-hidden="true" /> Reading stats
				<ChevronRight aria-hidden="true" />
			</a>
			<h2 className="journal-section" id="profile-settings" tabIndex={-1}>
				Settings
			</h2>
			{children}
			<h2 className="journal-section" id="account-heading" tabIndex={-1}>
				Account and history
			</h2>
			<div className="actions">
				{live ? (
					owner !== "guest" && (
						<Suspense fallback={<span role="status">Loading account…</span>}>
							<CloudAccount />
						</Suspense>
					)
				) : (
					<Account />
				)}
				<ConfirmErase />
			</div>
		</div>
	);
}
