import { FollowNarration, SpokenLine } from "../narration/Spoken";
import { isPrepared, type Story, sourceLabel } from "@riffle/core/catalog";
import { translations } from "@riffle/core/hindi";
import { animate } from "motion/mini";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { BookLink } from "../feed/Card";
import { Player } from "../narration/Player";
import { openLink } from "../navigation";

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
	passageNotice,
}: {
	passageNotice?: ReactNode;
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
	const prepared = isPrepared(story);
	const translation = translations[story.id];
	const translated = hindi && !prepared && !!translation?.passage.length;
	const paragraphs = translated ? translation.passage : story.passage.en;
	const continuation = prepared && !passageNotice && story.passage.continuation;
	const hindiHook = prepared && hindi && !!story.hookHi;
	return (
		<FollowNarration>
			<article ref={article}>
				{continuation && (
					<section className="continuation" lang="en">
						<span className="label">{story.title} · English original</span>
						{continuation.paragraphs.map((line, index) => (
							<p key={story.id + index}>{line}</p>
						))}
						{continuation.next !== null ? (
							<a
								className="primary"
								onClick={openLink}
								href={"#/volume/" + story.id + "/" + continuation.next}
							>
								Continue reading
							</a>
						) : (
							<h2>End of book</h2>
						)}
					</section>
				)}
				<div className="flex flex-wrap justify-between items-center gap-3">
					<span className="label">
						{prepared
							? story.topic
							: translated
								? "Hindi translation"
								: credit(story)}
					</span>
					{(prepared ? story.hookHi : translation?.passage.length) ? (
						<button className="pill" type="button" onClick={toggle}>
							{prepared ? (
								hindiHook ? (
									"Intro in English"
								) : (
									<span lang="hi">भूमिका हिन्दी में</span>
								)
							) : translated ? (
								"English"
							) : (
								<span lang="hi">हिन्दी</span>
							)}
						</button>
					) : null}
				</div>
				{prepared ? (
					<>
						{!hindiHook && story.setup && (
							<p className="prepared-opening" lang="en">
								{story.setup}
							</p>
						)}
						<h1 lang={hindiHook ? "hi" : "en"}>
							{hindiHook ? story.hookHi : story.hook}
						</h1>
						{hindiHook && (
							<span className="fine" lang="hi">
								व्याख्या और मूल पाठ अंग्रेज़ी में हैं।
							</span>
						)}
						<p className="prepared-answer" lang="en">
							{story.reveal}
						</p>
						<div className="prepared-source">
							<span className="label">
								English original · {sourceLabel(story)}
							</span>
							<h2>{story.title}</h2>
						</div>
					</>
				) : (
					<>
						<h1>{story.title}</h1>
						<Player story={story} layer="read" />
					</>
				)}
				{passageNotice ?? (
					<>
						{prepared && <Player story={story} layer="read" />}
						<section lang={translated ? "hi" : "en"}>
							{paragraphs.map((line, i) => (
								<p
									key={story.id + i}
									data-chapter={story.id}
									data-source-block={prepared ? story.sourceOrdinal : undefined}
									data-paragraph={i + 1}
								>
									{story.format === "Quote" && story.quoteIndex === i ? (
										<mark>{line}</mark>
									) : (
										<SpokenLine
											line={line}
											block={
												isPrepared(story) ? story.sourceOrdinal : undefined
											}
										/>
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
							{isPrepared(story) && story.access === "complete" && (
								<a
									className="pill"
									onClick={openLink}
									href={
										"#/volume/" + story.id + "/" + (story.sourceOrdinal ?? 0)
									}
								>
									Open full book here
								</a>
							)}
							<a
								className="pill"
								href={"#/book/" + story.id}
								onClick={openLink}
							>
								Stay with this book
							</a>
						</div>
					</>
				)}
				<BookLink story={story} />
			</article>
		</FollowNarration>
	);
}
