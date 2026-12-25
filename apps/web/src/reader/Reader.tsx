import { type Story, sourceLabel } from "../fixtures/catalog";
import { BookLink } from "../feed/Card";

export function Reader({
	story,
	hindi,
	toggle,
}: {
	story: Story;
	hindi: boolean;
	toggle: () => void;
}) {
	const translated = hindi && "hi" in story.passage;
	const paragraphs = translated ? story.passage.hi : story.passage.en;
	return (
		<article>
			<div className="flex flex-wrap justify-between items-center gap-3">
				<span className="label">
					{translated
						? "Hindi translation"
						: story.access === "excerpt"
							? "Original excerpt"
							: story.access === "retelling"
								? sourceLabel(story)
								: story.format === "Quote"
									? "Original · " + sourceLabel(story)
									: "English " + story.credit.toLowerCase()}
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
