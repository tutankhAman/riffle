import {
	allStories,
	isPrepared,
	type PreparedStory,
	type Story,
} from "@riffle/core/catalog";
import { conversationQuestion } from "@riffle/core/conversation";
import { discoverLanguage, languageTag } from "@riffle/core/languages";
import { type Outcome, reviewAt } from "@riffle/core/library";
import { related } from "@riffle/core/weekly";
import {
	ArrowRight,
	Check,
	CircleDashed,
	CornerDownRight,
	MessagesSquare,
	Mic,
	Square,
	X,
} from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { account } from "../account/port";
import { BookLink } from "../feed/Card";
import { cardTheme } from "../feed/cardTheme";
import { coverUrl } from "../feed/covers";
import { update, useSession } from "../library/session";
import { openLink } from "../navigation";
import { useNotes } from "../notes/store";
import { useReadingFeatures } from "../reader/useReadingFeatures";
import { recallCopy } from "./copy";
import { assess, complete, matchesReference, prompts } from "./model";
import { useDictation, withDictation } from "./useDictation";
import { type RecallText, useRecallText } from "./useRecallText";
import "./recall.css";

type Props = { story: Story; active: boolean; later: () => void };
const limit = 2000;
const Conversation = lazy(() => import("./Conversation"));

type Copy = typeof recallCopy.en;
function Answer({
	copy,
	question,
	active,
	story,
	busy,
	expired,
	check,
	later,
	skip,
}: Props & {
	copy: Copy;
	question: string;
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
					aria-label={copy.answer}
					placeholder={copy.placeholder}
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
							<MessagesSquare /> {copy.talk}
						</button>
					)}
					{voice.phase !== "idle" ? (
						<>
							<button type="button" onClick={voice.cancel}>
								{copy.cancel}
							</button>
							{voice.phase === "recording" && (
								<button type="button" onClick={voice.stop}>
									<Square fill="currentColor" /> {copy.stop}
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
							<Mic /> {copy.dictate}
						</button>
					)}
				</div>
			</div>
			{talk && allowed && active && isPrepared(story) && (
				<Suspense fallback={<p role="status">{copy.opening}</p>}>
					<Conversation
						question={question}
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
			{practice && <small>{copy.practiceOnly}</small>}
			{expired && <p role="alert">{copy.expired}</p>}
			{tooLong && (
				<p role="alert">{copy.tooLong.replace("{limit}", String(limit))}</p>
			)}
			<small role="status">
				{
					{
						idle: voice.notice,
						requesting: copy.requesting,
						recording: copy.recording,
						transcribing: voice.processing,
					}[voice.phase]
				}
			</small>
			<small>
				{voice.disclosure}{" "}
				{isPrepared(story)
					? import.meta.env?.VITE_RIFFLE_CLOUD === "true"
						? account
							? copy.cloud
							: copy.signIn
						: copy.local
					: copy.sample}
			</small>
			{!practice && <small>{copy.reviewHint}</small>}
			<div className="recall-actions">
				{!practice && (
					<button
						className="pill"
						type="button"
						disabled={disabled}
						onClick={later}
					>
						{copy.later}
					</button>
				)}
				<button
					className="pill"
					type="button"
					disabled={disabled}
					onClick={() => skip(practice)}
				>
					{practice ? copy.endPractice : copy.dismiss}
				</button>
				<button
					className="recall-submit"
					type="submit"
					disabled={disabled || tooLong || !answer.trim()}
				>
					{busy ? copy.checking : practice ? copy.review : copy.submit}{" "}
					<ArrowRight />
				</button>
			</div>
		</form>
	);
}

function Reflection({ story, copy }: { story: PreparedStory; copy: Copy }) {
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
			<summary>{copy.earlierNote}</summary>
			{quote && <blockquote lang={note.quoteLanguage}>{quote}</blockquote>}
			<p dir="auto">{note.body}</p>
		</details>
	) : null;
}
function Feedback({
	story,
	outcome,
	copy,
	text,
	lang,
}: {
	story: Story;
	outcome: Outcome;
	copy: Copy;
	text: RecallText;
	lang: string;
}) {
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
		skip: copy.dismissed,
		uncertain: copy.uncertain,
		partial: copy.partial,
		success: prepared ? copy.success : copy.sampleSuccess,
		correct: copy.correct,
		incorrect: copy.incorrect,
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
				<strong lang={lang}>{text.captured}</strong>
				{outcome === "uncertain" && (
					<div className="recall-actions">
						<button
							className="pill"
							type="button"
							aria-pressed={review === "incorrect"}
							onClick={() => setReview("incorrect")}
						>
							<X /> {copy.missed}
						</button>
						<button
							className="pill"
							type="button"
							aria-pressed={review === "correct"}
							onClick={() => setReview("correct")}
						>
							<Check /> {copy.gotIt}
						</button>
					</div>
				)}
				<p lang={lang}>{text.missing}</p>
				{prepared && outcome !== "skip" && (
					<Reflection story={story} copy={copy} />
				)}
			</div>
			<small>
				{outcome === "uncertain" || outcome === "skip"
					? copy.unassessed
					: copy.assessed}
				{!prepared && " · " + copy.simulated}
			</small>
			{prepared && story.access === "complete" && (
				<a className="primary" onClick={openLink} href={"/read/" + story.id}>
					{copy.continueReading} <ArrowRight />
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
				{original ? copy.revisitPassage : copy.revisitRetelling} <ArrowRight />
			</a>
			{connection && outcome !== "skip" && (
				<a
					className="related-idea"
					href={"/read/" + connection.story.id}
					onClick={openLink}
				>
					<span>
						{copy.related} · {connection.story.title}
					</span>
					<span lang={lang}>{text.reason ?? connection.reason}</span>{" "}
					<ArrowRight />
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
	const language = discoverLanguage(data.taste);
	const copy = recallCopy[language];
	const {
		text,
		pending: translating,
		failed,
		retry,
	} = useRecallText(story, language, active);
	const lang = failed || translating ? "en" : languageTag(language);
	const question = text?.question;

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
				(matchesReference(answer, story.answer) ||
					(text && matchesReference(answer, text.captured)))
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
			aria-label={copy.recall}
			lang={languageTag(language)}
		>
			<div className="recall-body" data-answered={Boolean(result)}>
				<BookLink story={story} print={coverUrl(story.bookId)} />
				<div className="recall-question">
					<span className="label">{copy.recall}</span>
					<h1 lang={lang}>{question}</h1>
					{translating && <small role="status">{copy.translating}</small>}
					{failed && (
						<button type="button" className="pill" onClick={retry}>
							{copy.retry}
						</button>
					)}
				</div>
				{!text || !question ? (
					<p role="status">{copy.unavailable}</p>
				) : result ? (
					<>
						<Feedback
							lang={lang}
							text={text}
							copy={copy}
							story={story}
							outcome={result}
						/>
						{practice && <small>{copy.practice}</small>}
					</>
				) : (
					<Answer
						later={later}
						question={question}
						copy={copy}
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
