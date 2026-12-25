import { Player } from "../narration/Player";
import { translations } from "@riffle/core/hindi";
import { animate } from "motion/mini";
import { useLayoutEffect, useRef } from "react";
import { type Story, sourceLabel } from "@riffle/core/catalog";
import { openLink } from "../navigation";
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
	const translated = hindi;
	const paragraphs = translated
		? translations[story.id].passage
		: story.passage.en;
	return (
		<article ref={article}>
			<div className="flex flex-wrap justify-between items-center gap-3">
				<span className="label">
					{translated ? "Hindi translation" : credit(story)}
				</span>
				<button className="pill" type="button" onClick={toggle}>
					{translated ? "English" : <span lang="hi">हिन्दी</span>}
				</button>
			</div>
			<h1>{story.title}</h1>
			<Player story={story} layer="read" />
			<section lang={translated ? "hi" : "en"}>
				{paragraphs.map((line, i) => (
					<p key={story.id + i} data-chapter={story.id} data-paragraph={i + 1}>
						{story.format === "Quote" && story.quoteIndex === i ? (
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
			{story.access === "excerpt" && <h2>End of available excerpt</h2>}
			<div className="actions">
				{story.credit === "Original" && (
					<a
						className="primary"
						onClick={openLink}
						href={
							"#/source/" +
							story.id +
							"/" +
							(story.format === "Quote" ? story.quoteIndex + 1 : 1)
						}
					>
						Read the passage
					</a>
				)}
				<a className="pill" href={"#/book/" + story.id} onClick={openLink}>
					Stay with this book
				</a>
			</div>
			<BookLink story={story} />
		</article>
	);
}
