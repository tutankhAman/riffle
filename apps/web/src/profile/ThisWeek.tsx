import { isPrepared, type Story } from "@riffle/core/catalog";
import { reviewAt } from "@riffle/core/library";
import {
	selectedStep,
	weekly,
	weekOf,
	type Suggestion,
} from "@riffle/core/weekly";
import { ArrowRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { account } from "../account/port";
import { currentData, useSession } from "../library/session";
import { openLink } from "../navigation";
import { nextReview } from "../recall/model";
import { Recall } from "../recall/Recall";
import { duration } from "./calendar";

type Preferences = {
	available: boolean;
	enabled: boolean;
	week: string | null;
	choice: Suggestion | null;
};

export function Review({ story, close }: { story: Story; close: () => void }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [state, show] = useState<"loading" | "ready" | "unavailable">(
		"loading",
	);
	useEffect(() => {
		const panel = dialog.current;
		panel?.showModal();
		const controller = new AbortController();
		async function open() {
			if (isPrepared(story)) {
				const { openEdition } = await import("../feed/prepared");
				controller.signal.throwIfAborted();
				await openEdition(story, controller.signal);
			}
			const entry = currentData().history[story.bookId];
			if (!controller.signal.aborted)
				show(
					reviewAt(entry?.finished[story.id], entry?.attempts[story.id]) <=
						Date.now()
						? "ready"
						: "unavailable",
				);
		}
		void open().catch(() => {
			if (!controller.signal.aborted) show("unavailable");
		});
		return () => {
			controller.abort();
			panel?.close();
		};
	}, [story]);
	return createPortal(
		<dialog
			aria-label="Revisit an idea"
			className="week-review"
			ref={dialog}
			onCancel={close}
		>
			<button
				className="week-close"
				type="button"
				aria-label="Close review"
				onClick={close}
			>
				<X />
			</button>
			{state === "ready" ? (
				<Recall active story={story} later={close} />
			) : (
				<p role="status">
					{state === "loading"
						? "Opening question…"
						: "This review is no longer available."}
				</p>
			)}
		</dialog>,
		document.body,
	);
}

export function useWeeklyChoice(owner: string | undefined) {
	const [settings, set] = useState<Preferences>();
	const [saving, save] = useState<boolean>();
	const [failed, fail] = useState(false);
	const pending = useRef<AbortController | null>(null);
	async function refresh(enabled?: boolean) {
		if (!owner) return;
		if (pending.current) {
			if (enabled === undefined || saving !== undefined) return;
			pending.current.abort();
		}
		const controller = new AbortController();
		pending.current = controller;
		if (enabled !== undefined) save(enabled);
		try {
			const offsetMinutes = new Date().getTimezoneOffset();
			const path =
				enabled === undefined
					? `/v1/me/week?offsetMinutes=${offsetMinutes}`
					: "/v1/me/week";
			const result = await fetch(path, {
				cache: "no-store",
				redirect: "error",
				signal: AbortSignal.any([
					controller.signal,
					AbortSignal.timeout(10000),
				]),
				headers: { "x-reader": owner, "content-type": "application/json" },
				...(enabled === undefined
					? {}
					: {
							method: "POST",
							body: JSON.stringify({
								enabled,
								offsetMinutes,
							}),
						}),
			});
			if (!result.ok) throw Error();
			const value: Preferences = await result.json();
			if (!controller.signal.aborted) {
				set(value);
				if (enabled !== undefined) fail(value.enabled !== enabled);
			}
		} catch {
			if (!controller.signal.aborted && enabled !== undefined) fail(true);
		} finally {
			if (pending.current === controller) {
				pending.current = null;
				save(undefined);
			}
		}
	}
	const latest = useRef(refresh);
	latest.current = refresh;
	useEffect(() => {
		if (!owner) return;
		void latest.current();
		const update = () => {
			if (!document.hidden) void latest.current();
		};
		document.addEventListener("visibilitychange", update);
		return () => {
			pending.current?.abort();
			pending.current = null;
			document.removeEventListener("visibilitychange", update);
		};
	}, [owner]);
	useEffect(() => {
		if (!settings?.enabled || !settings.available) return;
		const timer = window.setInterval(() => {
			if (
				!document.hidden &&
				(!settings.choice || settings.week !== weekOf(new Date()))
			)
				void latest.current();
		}, 60000);
		return () => window.clearInterval(timer);
	}, [settings]);
	return { settings, saving, busy: saving !== undefined, failed, refresh };
}

export function useReadingDate() {
	const { data } = useSession();
	const [now, tick] = useState(() => Date.now());
	const today = new Date(now);
	useEffect(() => {
		const current = Date.now();
		const midnight = new Date(current);
		midnight.setHours(24, 0, 0, 0);
		const at = nextReview(data);
		const update = () => tick(Date.now());
		const timer = window.setTimeout(
			update,
			Math.max(
				1,
				Math.min(at > now ? at : Infinity, midnight.getTime()) - current,
			) + 50,
		);
		document.addEventListener("visibilitychange", update);
		return () => {
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", update);
		};
	}, [data, now]);
	return today;
}
export function ThisWeek({ stories }: { stories: readonly Story[] }) {
	const { data } = useSession();
	const today = useReadingDate();
	const [review, ask] = useState<Story>();
	const { settings, saving, busy, failed, refresh } = useWeeklyChoice(
		account?.owner,
	);
	const { steps, ms, active } = weekly(data, stories, today);
	const choice =
		settings?.enabled && settings.week === weekOf(today)
			? (settings.choice ?? undefined)
			: undefined;
	const picked = selectedStep(steps, choice);
	const next = picked ?? steps[0];
	const story = next?.story;
	const bookmark = story && data.history[story.bookId]?.volume;
	const link = story
		? next?.kind === "resume" &&
			bookmark &&
			isPrepared(story) &&
			bookmark.edition === story.editionId
			? "/volume/" + story.id + "/" + bookmark.position + "?resume"
			: "/read/" + story.id
		: "/discover";
	return (
		<section className="this-week" aria-label="This week">
			<div>
				<h2>This week</h2>
				<p>
					{active
						? "You read for " +
							duration(ms) +
							" on " +
							active +
							" of the last 7 days."
						: "No reading in the last 7 days."}{" "}
					{picked && choice?.reason}
				</p>
				{(settings?.enabled || settings?.available) && (
					<details>
						<summary>
							{picked
								? "Suggested by Sarvam Cowork"
								: "Weekly suggestion settings"}
						</summary>
						<p>
							Share reading days, total minutes and anonymous options with
							Sarvam Cowork once a week. Book names, notes and answers stay in
							Riffle. Turning this off removes the suggestion.
						</p>
						<label>
							<input
								type="checkbox"
								checked={saving ?? settings.enabled}
								disabled={busy}
								onChange={(e) => void refresh(e.currentTarget.checked)}
							/>{" "}
							Use Cowork suggestions
						</label>
						{failed && (
							<p role="alert">Couldn’t update this setting. Try again.</p>
						)}
					</details>
				)}
			</div>
			{next?.kind === "review" ? (
				<button
					className="week-next"
					type="button"
					onClick={() => ask(next.story)}
				>
					Recall · {next.story.title} <ArrowRight />
				</button>
			) : (
				<a className="week-next" onClick={openLink} href={link}>
					{story
						? (next?.kind === "resume" ? "Resume · " : "Related · ") +
							story.title
						: "Find a passage"}{" "}
					<ArrowRight />
				</a>
			)}
			{review && <Review story={review} close={() => ask(undefined)} />}
		</section>
	);
}
