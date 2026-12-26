import { account } from "../account/port";
import { isPrepared, type Story } from "@riffle/core/catalog";
import type { Outcome } from "@riffle/core/library";
import {
	ArrowRight,
	Check,
	CircleDashed,
	CornerDownRight,
	Mic,
	Square,
	X,
} from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { BookLink } from "../feed/Card";
import { cardTheme } from "../feed/cardTheme";
import { coverUrl } from "../feed/covers";
import { useSession, update } from "../library/session";
import { openLink } from "../navigation";
import { assess, complete, matchesReference, prompts } from "./model";
import { useDictation } from "./useDictation";
import "./recall.css";

type Props = { story: Story; active: boolean };
const limit = 2000;

function Answer({
	active,
	story,
	busy,
	expired,
	check,
	skip,
}: Props & {
	busy: boolean;
	expired: boolean;
	check: (text: string) => void;
	skip: () => void;
}) {
	const [answer, setAnswer] = useState("");
	const hosted = import.meta.env?.VITE_RIFFLE_CLOUD === "true";
	const enabled = hosted
		? Boolean(account)
		: import.meta.env?.VITE_RIFFLE_TEST_DICTATION === "true";
	const voice = useDictation(active && enabled, (text) => {
		setAnswer((draft) => [draft.trimEnd(), text].filter(Boolean).join(" "));
	});
	const disabled = expired || busy || voice.phase !== "idle" || !active;
	const tooLong = answer.length > limit;
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (!disabled && !tooLong && answer.trim()) check(answer.trim());
			}}
		>
			<div className="recall-input">
				<textarea
					aria-label="Your answer"
					placeholder="In your own words…"
					required
					readOnly={disabled}
					name="answer"
					autoComplete="off"
					rows={3}
					maxLength={limit}
					value={answer}
					onChange={(event) => setAnswer(event.currentTarget.value)}
				/>
				<div className="recall-mic">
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
					) : enabled && voice.available ? (
						<button type="button" disabled={disabled} onClick={voice.start}>
							<Mic /> Dictate
						</button>
					) : null}
				</div>
			</div>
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
						transcribing: "Transcribing with Sarvam…",
					}[voice.phase]
				}
			</small>
			<small>
				{enabled &&
					(voice.available
						? "Dictate sends audio to Sarvam for transcription. "
						: "Recording unavailable in this browser. ")}
				{isPrepared(story)
					? import.meta.env?.VITE_RIFFLE_CLOUD === "true"
						? account
							? "Sarvam Prism checks your submitted answer. Riffle saves only results and timing."
							: "Sign in for dictation and AI feedback, or review your answer yourself."
						: "Riffle and optional Sarvam Prism check submitted text. Riffle saves only results and timing."
					: "Sample feedback. Your text stays on this page."}
			</small>
			<div className="recall-actions">
				<button
					className="pill"
					type="button"
					disabled={disabled}
					onClick={skip}
				>
					Skip
				</button>
				<button
					className="recall-submit"
					type="submit"
					disabled={disabled || tooLong || !answer.trim()}
				>
					{busy ? "Checking…" : "Submit"} <ArrowRight />
				</button>
			</div>
		</form>
	);
}

function Feedback({ story, outcome }: { story: Story; outcome: Outcome }) {
	const [review, setReview] = useState<"correct" | "incorrect">();
	const heading = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		heading.current?.focus();
	}, []);
	const original = story.credit === "Original";
	const prepared = isPrepared(story);
	const sample = prepared ? undefined : prompts[story.id];
	const status = review ?? outcome;
	const title = {
		skip: "Skipped",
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
			</div>
			<small>
				{outcome === "uncertain" || outcome === "skip"
					? "Unassessed"
					: "Assessed"}
				{!prepared && " · Simulated feedback"}
			</small>
			<a
				className="primary"
				onClick={openLink}
				href={
					original
						? "#/source/" + story.id + "/" + (sample?.paragraph ?? 1)
						: "#/read/" + story.id
				}
			>
				{original ? "Revisit passage" : "Revisit retelling"} <ArrowRight />
			</a>
		</section>
	);
}

export function Recall({ story, active }: Props) {
	const { data } = useSession();
	const [result, setResult] = useState<Outcome>();
	const [expired, setExpired] = useState(false);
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

	async function check(answer: string) {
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
					<Feedback story={story} outcome={result} />
				) : (
					<Answer
						story={story}
						active={active}
						busy={busy}
						expired={expired}
						check={check}
						skip={() => submit("skip")}
					/>
				)}
			</div>
		</article>
	);
}
