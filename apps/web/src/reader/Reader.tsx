import { animate } from "motion/mini";
import { useLayoutEffect, useRef } from "react";
import { type Story, sourceLabel } from "../fixtures/catalog";
import { BookLink } from "../feed/Card";

function credit(story: Story) {
	if (story.access === "excerpt") return "Original excerpt";
	if (story.access === "retelling") return sourceLabel(story);
	if (story.format === "Quote") return "Original · " + sourceLabel(story);
	return "English " + story.credit.toLowerCase();
}

export function Reader({
	story,
	hindi,
	toggle,
}: {
	story: Story;
	hindi: boolean;
	toggle: () => void;
}) {
	const article = useRef<HTMLElement>(null);
	useLayoutEffect(() => {
		if (
			!article.current ||
			matchMedia("(prefers-reduced-motion: reduce)").matches
		)
			return;
		const animation = animate(
			article.current,
			{ transform: ["translateX(-24px)", "translateX(0)"], opacity: [0.7, 1] },
			{ duration: 0.18 },
		);
		return () => animation.stop();
	}, []);
	const translated = hindi && "hi" in story.passage;
	const paragraphs = translated ? story.passage.hi : story.passage.en;
	return (
		<article ref={article}>
			<div className="flex flex-wrap justify-between items-center gap-3">
				<span className="label">
					{translated ? "Hindi translation" : credit(story)}
				</span>
				{"hi" in story.passage && (
					<button className="pill" type="button" onClick={toggle}>
						{translated ? "English" : <span lang="hi">हिन्दी</span>}
					</button>
				)}
			</div>
			<h1>{story.title}</h1>
			<section lang={translated ? "hi" : "en"}>
				{paragraphs.map((line) => (
					<p key={line}>
						{story.format === "Quote" && story.hook === line ? (
							<mark>{line}</mark>
						) : (
							line
						)}
					</p>
				))}
			</section>
			{story.access === "retelling" && (
				<p>Editorial retelling. Source text unavailable.</p>
			)}
			<BookLink story={story} />
		</article>
	);
}
