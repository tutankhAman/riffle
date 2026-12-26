import { Clock3, Flame, CircleCheck, UserRound, Settings2 } from "lucide-react";
import { live } from "../account/port";
import { lazy, Suspense } from "react";
import { statistics } from "../recall/model";
import { useState } from "react";
import { type Story } from "@riffle/core/catalog";
import { openLink } from "../navigation";
import { uniqueBooks, ConfirmErase, ResumeLink } from "../library/Library";
import { summary, metrics } from "@riffle/core/library";
import { useSession, switchReader } from "../library/session";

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
export function Profile({ stories }: { stories: readonly Story[] }) {
	const { data, owner } = useSession();
	const recall = statistics(data);
	const books = uniqueBooks(stories).filter(
		(item) => data.history[item.bookId],
	);
	const [monthly, setMonthly] = useState(false);
	const today = new Date();
	const { ms, dna, streak } = summary(
		data,
		books,
		today,
		monthly ? today.getDate() : 30,
	);
	const month = today.toLocaleDateString("en", { month: "long" });
	const days = new Set(
		books.flatMap((book) =>
			Object.entries(data.history[book.bookId]?.days ?? {})
				.filter(
					([key, value]) =>
						value > 0 &&
						key.startsWith(
							today.getFullYear() + "-" + (today.getMonth() + 1) + "-",
						),
				)
				.map(([key]) => key),
		),
	);
	const started = books.filter(
		(item) => metrics(item, data.history[item.bookId]).units > 0,
	);
	const completed = started.filter(
		(item) => data.history[item.bookId]?.completed,
	);
	const current = books.filter(
		(item) =>
			(started.includes(item) || data.history[item.bookId]?.volume) &&
			!completed.includes(item),
	);
	return (
		<>
			<header className="profile-heading">
				<h1>
					{owner === "guest"
						? "Guest reader"
						: live || owner === "account"
							? "Your reading"
							: "Local test account"}
				</h1>
				{live && (
					<div className="actions">
						{owner === "guest" ? (
							<a className="pill" href="#/login" onClick={openLink}>
								<UserRound aria-hidden="true" />
								Log in or sign up
							</a>
						) : (
							<button
								type="button"
								className="pill"
								onClick={() => {
									const el = document.getElementById("account-heading");
									el?.focus();
									el?.scrollIntoView({ block: "start" });
								}}
							>
								<UserRound aria-hidden="true" />
								Manage account
							</button>
						)}
						<a className="pill" href="#/preferences" onClick={openLink}>
							<Settings2 aria-hidden="true" /> Preferences
						</a>
					</div>
				)}
			</header>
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
			<div className="activity-line">
				<span>
					<Clock3 aria-hidden="true" />
					Reading time <b>{Math.floor(ms / 1000)}s</b>
				</span>
				<span>
					<Flame aria-hidden="true" />
					Day streak <b>{streak}</b>
				</span>
				<span>
					<CircleCheck aria-hidden="true" />
					Assessed answers <b>{recall.assessed}</b>
				</span>
			</div>
			<h2>Reading DNA</h2>
			<div className="actions">
				<button
					type="button"
					className="pill"
					aria-pressed={!monthly}
					onClick={() => setMonthly(false)}
				>
					Last 30 days
				</button>
				<button
					type="button"
					className="pill"
					aria-pressed={monthly}
					onClick={() => setMonthly(true)}
				>
					This month
				</button>
			</div>
			<small>
				{monthly
					? "Share of active source reading time from " +
						month +
						" 1 through today"
					: "Share of active source reading time over the last 30 days"}
			</small>
			{monthly && (
				<p role="status">
					{days.size < 3 || !dna[0]
						? "Read on three days this month to see your portrait."
						: "You read on " +
							days.size +
							" days in " +
							month +
							". You spent the most time with " +
							dna[0].name +
							" (" +
							dna[0].percent +
							"%)."}
				</p>
			)}
			{dna.length ? (
				dna.map((row) => (
					<div className="dna" key={row.name}>
						<span>{row.name}</span>
						<progress value={row.percent} max={100} aria-label={row.name} />
						{row.percent}%
					</div>
				))
			) : (
				<p>Spend time with an original passage to see your genre mix.</p>
			)}
			<h2>Delayed recall</h2>
			<small>
				Latest result per idea. A missed answer returns in 10 minutes, a partial
				or uncertain answer in a day and a correct one in a week. Skip retires
				the question.
			</small>
			{recall.groups.map(
				(row) =>
					row.assessed > 0 && (
						<p key={row.label}>
							{row.label} · {row.success} of {row.assessed} assessed answers
							successful
						</p>
					),
			)}
			<div className="fine">
				{recall.uncertain} unassessed · {recall.skipped} skipped
			</div>
			<h2>Continue reading</h2>
			{current.map((item) => (
				<div className="actions" key={item.bookId}>
					<ResumeLink story={item} />
					<a onClick={openLink} href={"#/book/" + item.id}>
						{item.title}
					</a>
				</div>
			))}
			<div className="actions">
				<a className="pill" href="#/library" onClick={openLink}>
					View library
				</a>
				{!live && (
					<a className="pill" href="#/preferences" onClick={openLink}>
						<Settings2 aria-hidden="true" /> Preferences
					</a>
				)}
			</div>
			<h2 id="account-heading" tabIndex={-1}>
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
		</>
	);
}
