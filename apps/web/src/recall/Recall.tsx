import {
	allStories,
	isPrepared,
	type PreparedStory,
	type Story,
} from "@riffle/core/catalog";
import { discoverLanguage } from "@riffle/core/languages";
import { conversationQuestion } from "@riffle/core/conversation";
import { useReadingFeatures } from "../reader/useReadingFeatures";
import { useNotes } from "../notes/store";
import { related } from "@riffle/core/weekly";
import { account } from "../account/port";

import { reviewAt, type Outcome } from "@riffle/core/library";
import {
	ArrowRight,
	Check,
	CircleDashed,
	CornerDownRight,
	Mic,
	MessagesSquare,
	Square,
	X,
} from "lucide-react";
import { lazy, Suspense, useEffect, useState, useRef } from "react";
import { BookLink } from "../feed/Card";
import { cardTheme } from "../feed/cardTheme";
import { coverUrl } from "../feed/covers";
import { useSession, update } from "../library/session";
import { openLink } from "../navigation";
import { assess, complete, matchesReference, prompts } from "./model";
import { useDictation, withDictation } from "./useDictation";
import "./recall.css";

type Props = { story: Story; active: boolean; later: () => void };
const limit = 2000;
const Conversation = lazy(() => import("./Conversation"));

function Answer({
	active,
	story,
	busy,
	expired,
	check,
	later,
	skip,
}: Props & {
	busy: boolean;
	expired: boolean;
	check: (text: string, practice: boolean) => void;
	skip: (practice: boolean) => void;
}) {
	const [answer, setAnswer] = useState("");
	const [talk, open] = useState(false);
	const [practice, mark] = useState(false);
	const { data } = useSession();
	const entry = data.history[story.bookId];
	const allowed =
		isPrepared(story) &&
		conversationQuestion(story.id, story.prompt, "en") &&
		reviewAt(entry?.finished[story.id], entry?.attempts[story.id]) <=
			Date.now();
	const features = useReadingFeatures(active);
	const hosted = import.meta.env?.VITE_RIFFLE_CLOUD === "true";
	const enabled = hosted
		? Boolean(account)
		: features?.speech === true ||
			import.meta.env?.VITE_RIFFLE_TEST_DICTATION === "true";
	const language = discoverLanguage(data.taste);
	const voice = useDictation(
		active && !talk,
		(text) => {
			setAnswer((draft) => withDictation(draft, text));
		},
		enabled ? { sarvam: language } : { browser: language },
	);
	useEffect(() => {
		if (!active) open(false);
	}, [active]);
	const disabled = talk || expired || busy || voice.phase !== "idle" || !active;
	const tooLong = answer.length > limit;
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (!disabled && !tooLong && answer.trim())
					check(answer.trim(), practice);
			}}
		>
			<div className="recall-input">
				<textarea
					ref={voice.field}
					aria-label="Your answer"
					placeholder="In your own words…"
					required
					readOnly={disabled}
					name="answer"
					autoComplete="off"
					rows={3}
					maxLength={limit}
					value={withDictation(answer, voice.preview)}
					onChange={(event) => setAnswer(event.currentTarget.value)}
				/>
				<div className="recall-mic">
					{allowed && voice.phase === "idle" && (
						<button
							type="button"
							disabled={disabled}
							onClick={() => open(true)}
						>
							<MessagesSquare /> Talk it through
						</button>
					)}
					{voice.phase !== "idle" ? (
						<>
							<button type="button" onClick={voice.cancel}>
								Cancel
							</button>
							{voice.phase === "recording" && (
								<button type="button" onClick={voice.stop}>
									<Square fill="currentColor" /> Stop
								</button>
							)}
						</>
					) : (
						<button
							type="button"
							disabled={disabled}
							onClick={() => {
								if (!voice.available) voice.field.current?.focus();
								void voice.start();
							}}
						>
							<Mic /> Dictate
						</button>
					)}
				</div>
			</div>
			{talk && allowed && active && isPrepared(story) && (
				<Suspense fallback={<p role="status">Opening conversation…</p>}>
					<Conversation
						story={story}
						draft={answer}
						speak={enabled}
						live={features?.conversation === true}
						close={() => open(false)}
						applyDraft={(words) => {
							setAnswer(words);
							open(false);
						}}
						practice={() => mark(true)}
					/>
				</Suspense>
			)}
			{practice && (
				<small>
					Practice only · Review your answer without recording a result.
				</small>
			)}
			{expired && (
				<p role="alert">This question has expired. Nothing was recorded.</p>
			)}
			{tooLong && (
				<p role="alert">Shorten your answer to {limit} characters.</p>
			)}
			<small role="status">
				{
					{
						idle: voice.notice,
						requesting: "Waiting for microphone access…",
						recording: "Recording… Stops after 28 seconds.",
						transcribing: voice.processing,
					}[voice.phase]
				}
			</small>
			<small>
				{voice.disclosure}{" "}
				{isPrepared(story)
					? import.meta.env?.VITE_RIFFLE_CLOUD === "true"
						? account
							? "Sarvam Prism checks your submitted answer. Riffle saves only results and timing."
							: "Sign in for AI feedback or check your own answer."
						: "Riffle and optional Sarvam Prism check submitted text. Riffle saves only results and timing."
					: "Sample feedback. Your text stays on this page."}
			</small>
			{!practice && (
				<small>
					Later keeps this question due. Dismiss removes it from reviews.
				</small>
			)}
			<div className="recall-actions">
				{!practice && (
					<button
						className="pill"
						type="button"
						disabled={disabled}
						onClick={later}
					>
						Later
					</button>
				)}
				<button
					className="pill"
					type="button"
					disabled={disabled}
					onClick={() => skip(practice)}
				>
					{practice ? "End practice" : "Dismiss"}
				</button>
				<button
					className="recall-submit"
					type="submit"
					disabled={disabled || tooLong || !answer.trim()}
				>
					{busy ? "Checking…" : practice ? "Review answer" : "Submit"}{" "}
					<ArrowRight />
				</button>
			</div>
		</form>
	);
}

function Reflection({ story }: { story: PreparedStory }) {
	const notebook = useNotes();
	const note = notebook?.notes.find(
		(n) =>
			n.edition === story.editionId &&
			(n.idea === story.id || n.block === story.sourceOrdinal),
	);
	const [quote, setQuote] = useState("");
	useEffect(() => {
		setQuote(note?.quote ?? "");
		if (!note || note.quote) return;
		const controller = new AbortController();
		void import("../reader/useBook")
			.then(({ volumeWindow }) =>
				volumeWindow(story, note.block, controller.signal),
			)
			.then((data) => {
				if (!controller.signal.aborted)
					setQuote(data?.blocks[0]?.text.slice(note.start, note.end) ?? "");
			})
			.catch(() => {});
		return () => controller.abort();
	}, [note, story]);
	return note ? (
		<details className="earlier-thought" open>
			<summary>Your earlier note</summary>
			{quote && <blockquote lang={note.quoteLanguage}>{quote}</blockquote>}
			<p dir="auto">{note.body}</p>
		</details>
	) : null;
}
function Feedback({ story, outcome }: { story: Story; outcome: Outcome }) {
	const [review, setReview] = useState<"correct" | "incorrect">();
	const heading = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		heading.current?.focus();
	}, []);
	const original = story.credit === "Original";
	const prepared = isPrepared(story);
	const connection = related(story, allStories);
	const sample = prepared ? undefined : prompts[story.id];
	const status = review ?? outcome;
	const title = {
		skip: "Dismissed",
		uncertain: "Review it yourself",
		partial: "Partly recalled",
		success: prepared ? "You recalled the idea" : "You recalled both details",
		correct: "You got it",
		incorrect: "Not quite",
	}[status];
	const Icon = {
		skip: ArrowRight,
		uncertain: CircleDashed,
		partial: CornerDownRight,
		success: Check,
		correct: Check,
		incorrect: X,
	}[status];
	return (
		<section className="recall-feedback" data-result={status}>
			<h2 tabIndex={-1} ref={heading} aria-live="polite">
				<span key={status}>
					<Icon />
				</span>
				{title}
			</h2>
			<div className="recall-explanation">
				<strong>{prepared ? story.answer : sample?.captured}</strong>
				{outcome === "uncertain" && (
					<div className="recall-actions">
						<button
							className="pill"
							type="button"
							aria-pressed={review === "incorrect"}
							onClick={() => setReview("incorrect")}
						>
							<X /> Missed it
						</button>
						<button
							className="pill"
							type="button"
							aria-pressed={review === "correct"}
							onClick={() => setReview("correct")}
						>
							<Check /> Got it
						</button>
					</div>
				)}
				<p>{prepared ? story.reveal : sample?.missing}</p>
				{prepared && outcome !== "skip" && <Reflection story={story} />}
			</div>
			<small>
				{outcome === "uncertain" || outcome === "skip"
					? "Unassessed"
					: "Assessed"}
				{!prepared && " · Simulated feedback"}
			</small>
			{prepared && story.access === "complete" && (
				<a className="primary" onClick={openLink} href={"/read/" + story.id}>
					Continue reading <ArrowRight />
				</a>
			)}
			<a
				className={
					prepared && story.access === "complete"
						? "continue-chapter"
						: "primary"
				}
				onClick={openLink}
				href={
					original
						? "/source/" + story.id + "/" + (sample?.paragraph ?? 1)
						: "/read/" + story.id
				}
			>
				{original ? "Revisit passage" : "Revisit retelling"} <ArrowRight />
			</a>
			{connection && outcome !== "skip" && (
				<a
					className="related-idea"
					href={"/read/" + connection.story.id}
					onClick={openLink}
				>
					<span>Related passage · {connection.story.title}</span>
					{connection.reason} <ArrowRight />
				</a>
			)}
		</section>
	);
}

export function Recall({ story, active, later }: Props) {
	const { data } = useSession();
	const [result, setResult] = useState<Outcome>();
	const [expired, setExpired] = useState(false);
	const [practice, setPractice] = useState(false);
	const [busy, setBusy] = useState(false);
	const pending = useRef<AbortController | null>(null);
	useEffect(() => () => pending.current?.abort(), []);
	const prepared = isPrepared(story);
	const hindi = !prepared && data.taste.hindi;
	const question = prepared
		? story.prompt
		: prompts[story.id]?.[hindi ? "hi" : "en"];

	function submit(outcome: Outcome) {
		if (!update((current) => complete(current, story, outcome, Date.now()))) {
			setExpired(true);
			return;
		}
		setResult(outcome);
	}

	async function check(answer: string, assisted: boolean) {
		if (assisted) {
			setPractice(true);
			setResult("uncertain");
			return;
		}
		if (pending.current) return;
		if (!isPrepared(story)) return submit(assess(story, answer));
		if (import.meta.env?.VITE_RIFFLE_CLOUD === "true" && !account)
			return submit("uncertain");
		const controller = new AbortController();
		pending.current = controller;
		setBusy(true);
		let outcome: Outcome = "uncertain";
		try {
			const { createClient } = await import("@riffle/api-client");
			controller.signal.throwIfAborted();
			const res = await createClient(location.origin).recall.post(
				{ idea: story.id, answer },
				{
					fetch: {
						signal: AbortSignal.any([
							controller.signal,
							AbortSignal.timeout(12000),
						]),
						redirect: "error",
					},
				},
			);
			if (res.status === 404) {
				setExpired(true);
				return;
			}
			const decision = res.data?.outcome;
			if (
				decision === "success" ||
				decision === "partial" ||
				decision === "incorrect"
			)
				outcome = decision;
			else if (
				decision === "uncertain" &&
				matchesReference(answer, story.answer)
			)
				outcome = "success";
		} catch {
			// An unavailable assessment still permits unscored self-review.
		} finally {
			pending.current = null;
			if (!controller.signal.aborted) setBusy(false);
		}
		if (!controller.signal.aborted) submit(outcome);
	}

	return (
		<article
			className="card recall"
			style={cardTheme(story.bookId)}
			aria-label="Recall"
		>
			<div className="recall-body" data-answered={Boolean(result)}>
				<BookLink story={story} print={coverUrl(story.bookId)} />
				<div className="recall-question">
					<span className="label">Recall</span>
					<h1 lang={hindi ? "hi" : "en"}>{question}</h1>
				</div>
				{!question ? (
					<p role="status">Question unavailable.</p>
				) : result ? (
					<>
						<Feedback story={story} outcome={result} />
						{practice && <small>Practice · No attempt recorded.</small>}
					</>
				) : (
					<Answer
						later={later}
						story={story}
						active={active}
						busy={busy}
						expired={expired}
						check={check}
						skip={(assisted) => {
							if (!assisted) return submit("skip");
							setPractice(true);
							setResult("skip");
						}}
					/>
				)}
			</div>
		</article>
	);
}
