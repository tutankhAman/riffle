import { UserRound, ChartNoAxesColumn } from "lucide-react";
import { live } from "../account/port";
import { lazy, Suspense, useState } from "react";
import { type Story } from "@riffle/core/catalog";
import { openLink } from "../navigation";
import { uniqueBooks, ConfirmErase } from "../library/Library";
import { metrics } from "@riffle/core/library";
import { useSession, switchReader } from "../library/session";

export const ReadingSettings = lazy(() =>
	import("../reader/Preferences").then((m) => ({
		default: m.ProfileReadingSettings,
	})),
);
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
export function Profile({
	stories,
	children,
}: {
	children: React.ReactNode;
	stories: readonly Story[];
}) {
	const { data, owner } = useSession();

	const books = uniqueBooks(stories).filter(
		(item) => data.history[item.bookId],
	);
	const started = books.filter(
		(item) => metrics(item, data.history[item.bookId]).units > 0,
	);
	const completed = started.filter(
		(item) => data.history[item.bookId]?.completed,
	);
	return (
		<>
			<header className="profile-heading">
				<h1>
					{owner === "guest"
						? "Guest reader"
						: live || owner === "account"
							? "Profile settings"
							: "Local test account"}
				</h1>
				<div className="actions">
					{live &&
						(owner === "guest" ? (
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
						))}
					<a className="pill" href="#/stats" onClick={openLink}>
						<ChartNoAxesColumn aria-hidden="true" /> Reading stats
					</a>
				</div>
			</header>
			{children}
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
