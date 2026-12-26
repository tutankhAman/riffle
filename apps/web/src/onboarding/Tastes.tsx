import { Check, Plus } from "lucide-react";
import { useState } from "react";
import type { Story } from "@riffle/core/catalog";
import { genres, type Taste } from "@riffle/core/library";
import { openLink } from "../navigation";

export function Tastes({
	taste,
	stories,
	apply,
	first,
	welcome = false,
}: {
	taste: Taste;
	stories: readonly Story[];
	apply: (taste: Taste) => void;
	first: boolean;
	welcome?: boolean;
}) {
	const [draft, edit] = useState(taste);
	const [sample, next] = useState(-1);
	const examples = stories.slice(0, 3);
	const current = examples[sample];
	function rate(liked: boolean) {
		if (!current) return;
		const samples = draft.samples.filter((id) => id !== current.id);
		if (liked) samples.push(current.id);
		edit({ ...draft, samples });
		next(sample + 1);
	}
	return (
		<>
			<h1>{first ? "Choose your interests" : "Reading interests"}</h1>
			<p>Choose as many as you like to shape your Discover feed.</p>
			<div className="actions interests">
				{genres.map((genre) => (
					<button
						type="button"
						className="pill"
						key={genre}
						aria-pressed={draft.genres.includes(genre)}
						onClick={() =>
							edit({
								...draft,
								genres: draft.genres.includes(genre)
									? draft.genres.filter((item) => item !== genre)
									: [...draft.genres, genre],
							})
						}
					>
						{draft.genres.includes(genre) ? (
							<Check aria-hidden="true" />
						) : (
							<Plus aria-hidden="true" />
						)}
						{genre}
					</button>
				))}
			</div>
			<h2>Reading language</h2>
			<div className="actions languages">
				{["English", "Hindi"].map((language, i) => (
					<button
						className="pill"
						type="button"
						key={language}
						aria-pressed={draft.hindi === (i === 1)}
						onClick={() =>
							edit({
								...draft,
								hindi: i === 1,
								narrateHindi: first ? i === 1 : draft.narrateHindi,
							})
						}
					>
						{language}
					</button>
				))}
			</div>
			{examples.length > 0 && (
				<>
					{" "}
					<h2>Try a sample</h2>
					<small>
						Optional. These choices tune topics without liking a book.
					</small>
					{sample < 0 && (
						<div className="actions">
							<button className="pill" type="button" onClick={() => next(0)}>
								Show samples
							</button>
						</div>
					)}
					{current && (
						<div className="sample">
							<span className="label">
								Sample {sample + 1} of {examples.length}
							</span>
							<p>
								{"prepared" in current
									? draft.hindi
										? current.hookHi
										: [current.setup, current.hook].filter(Boolean).join(" ")
									: current.passage.en[0]}
							</p>
							<div className="actions">
								<button
									type="button"
									className="pill"
									onClick={() => rate(true)}
								>
									More like this
								</button>
								<button
									type="button"
									className="pill"
									onClick={() => rate(false)}
								>
									Pass
								</button>
							</div>
						</div>
					)}
					{sample === examples.length && <p role="status">Samples complete</p>}
				</>
			)}
			<div className="actions">
				<button
					type="button"
					className="primary"
					onClick={() => apply({ ...draft, introduced: true })}
				>
					{welcome ? "Continue" : first ? "Show my feed" : "Save interests"}
				</button>
				{first ? (
					<button
						className="pill"
						type="button"
						onClick={() => apply({ ...taste, introduced: true })}
					>
						Skip
					</button>
				) : (
					<a href="#/preferences" onClick={openLink}>
						Cancel
					</a>
				)}
			</div>
		</>
	);
}
