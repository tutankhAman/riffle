import { isPrepared } from "@riffle/core/catalog";
import { useEffect, useState, useRef } from "react";
import { openLink } from "../navigation";
import { useSession, update } from "../library/session";
import type { Outcome } from "@riffle/core/library";
import { assess, complete, due, nextReview, prompts } from "./model";
export function ReviewLink({ fallback }: { fallback: boolean }) {
	const { data } = useSession();
	const at = nextReview(data);
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		if (!Number.isFinite(at) || at <= now) return;
		const timer = setTimeout(
			() => setNow(Date.now()),
			Math.max(0, at - Date.now()),
		);
		return () => clearTimeout(timer);
	}, [at, now]);
	if (at <= now)
		return (
			<a className="taste-link" href="#/recall" onClick={openLink}>
				Recall an idea
			</a>
		);
	return fallback ? (
		<a className="taste-link" href="#/onboarding" onClick={openLink}>
			Choose interests
		</a>
	) : null;
}
export function Recall({ feed }: { feed: string }) {
	const { data } = useSession();
	const [story] = useState(() => due(data, Date.now()));
	const [result, setResult] = useState<Outcome>();
	const [expired, setExpired] = useState(false);
	const feedback = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		if (result) feedback.current?.focus();
	}, [result]);
	if (!story)
		return (
			<>
				<h1>Recall</h1>
				<p>
					Finish reading an idea first. A question will appear in Discover after
					30 seconds.
				</p>
			</>
		);
	const prepared = isPrepared(story);
	const prompt = prepared
		? {
				en: story.prompt,
				hi: story.prompt,
				paragraph: 1,
				captured: story.answer,
				missing: "",
			}
		: prompts[story.id];
	if (!prompt) return <p role="status">Question unavailable.</p>;
	const original = story.credit === "Original";
	const hindi = !prepared && data.taste.hindi;
	function submit(outcome: Outcome) {
		if (!story || result) return;
		if (!update((current) => complete(current, story, outcome, Date.now()))) {
			setExpired(true);
			return;
		}
		setResult(outcome);
	}
	return (
		<>
			<div className="label">Delayed recall · {story.title}</div>
			<h1 lang={hindi ? "hi" : "en"}>{hindi ? prompt.hi : prompt.en}</h1>
			{result ? (
				<section className="sample">
					<h2 tabIndex={-1} ref={feedback}>
						{
							{
								skip: "Skipped",
								uncertain: "Review it yourself",
								partial: "Partly recalled",
								success: "You recalled both details",
							}[result]
						}
					</h2>
					{result === "uncertain" && (
						<p>
							{prepared
								? prompt.captured
								: "The sample checker couldn’t match your answer. Compare it with the passage."}
						</p>
					)}
					{(result === "success" || result === "partial") && (
						<p>
							{prompt.captured}{" "}
							{result === "partial" && "One detail to revisit. "}
							{prompt.missing}
						</p>
					)}
					<small>
						{prepared ? "Self-review" : "Simulated feedback"} ·{" "}
						{result === "skip" || result === "uncertain"
							? "Unassessed"
							: "Assessed"}
					</small>
					<div className="actions">
						<a
							className="primary"
							onClick={openLink}
							href={
								original
									? "#/source/" + story.id + "/" + prompt.paragraph
									: "#/read/" + story.id
							}
						>
							{original ? "Revisit passage" : "Revisit retelling"}
						</a>
						<a className="pill" onClick={openLink} href={feed}>
							Return to discovery
						</a>
					</div>
				</section>
			) : (
				<form
					onSubmit={(event) => {
						event.preventDefault();
						const answer = new FormData(event.currentTarget).get("answer");
						if (typeof answer === "string" && answer.trim())
							submit(assess(story, answer));
					}}
				>
					{expired && (
						<p role="alert">This question has expired. Nothing was recorded.</p>
					)}
					<label>
						Your answer
						<textarea
							required
							name="answer"
							autoComplete="off"
							rows={4}
							maxLength={2000}
							onInput={(event) =>
								event.currentTarget.setCustomValidity(
									event.currentTarget.value.trim()
										? ""
										: "Write an answer or skip.",
								)
							}
						/>
					</label>
					<small>
						{prepared
							? "Compare your answer with the original."
							: "Simulated feedback in English."}{" "}
						Your words stay on this page. Only the outcome and time since
						reading are saved.
					</small>
					<div className="actions">
						<button className="primary" type="submit" disabled={expired}>
							Submit
						</button>
						<button
							className="pill"
							type="button"
							disabled={expired}
							onClick={() => submit("skip")}
						>
							Skip
						</button>
					</div>
				</form>
			)}
		</>
	);
}
