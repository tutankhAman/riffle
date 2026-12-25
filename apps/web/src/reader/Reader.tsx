import type { Story } from "../fixtures/catalog";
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
						: story.access === "complete"
							? "English retelling"
							: "Original excerpt"}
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
					<p key={line}>{line}</p>
				))}
			</section>
			<BookLink story={story} />
		</article>
	);
}
