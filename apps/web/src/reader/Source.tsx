import { FollowNarration, SpokenLine } from "../narration/Spoken";
import { ReaderToolbar } from "./ReaderToolbar";
import { account } from "../account/port";
import { translations } from "@riffle/core/hindi";
import { switchText, Player } from "../narration/Player";
import { useSession } from "../library/session";
import { useLayoutEffect, useRef, useState, useMemo } from "react";
import {
	bookOrder,
	isPrepared,
	sourceLabel,
	type Story,
} from "@riffle/core/catalog";
import { openLink } from "../navigation";
import { remember, report, validPosition, type Position } from "./positions";

type SourceProps = {
	story: Story;
	paragraph: number;
	large: boolean;
	toggleSize: () => void;
	mixed: string;
};

function Report({ story, paragraph }: { story: Story; paragraph: number }) {
	const [reason, setReason] = useState("Wrong paragraph");
	const [state, setState] = useState<"idle" | "confirm" | "saved" | "failed">(
		"idle",
	);
	if (state === "saved")
		return (
			<span role="status">
				{account ? "Mismatch submitted." : "Mismatch saved on this device."}
			</span>
		);
	if (state === "confirm")
		return (
			<div className="actions">
				<span>
					Flag paragraph {paragraph} for {account ? "review" : "local review"}?
				</span>
				<select
					aria-label="Report reason"
					value={reason}
					onChange={(event) => setReason(event.target.value)}
				>
					<option>Wrong paragraph</option>
					<option>Inaccurate translation</option>
					<option>Audio mismatch</option>
					<option>Incorrect attribution</option>
				</select>
				<button
					type="button"
					className="pill"
					onClick={() =>
						report(story, paragraph, reason)
							.then(() => setState("saved"))
							.catch(() => setState("failed"))
					}
				>
					Save report
				</button>
				<button type="button" className="pill" onClick={() => setState("idle")}>
					Cancel
				</button>
			</div>
		);
	return (
		<button className="pill" type="button" onClick={() => setState("confirm")}>
			{state === "failed" ? "Retry report" : "Report mismatch"}
		</button>
	);
}

export function Source({
	story,
	paragraph,
	large,
	toggleSize,
	mixed,
}: SourceProps) {
	const { hindi } = useSession().data.taste;
	const chapters = useMemo(() => bookOrder(story), [story]);
	const prepared = isPrepared(story);
	const canTranslate =
		!prepared &&
		chapters.every((chapter) => !!translations[chapter.id]?.passage.length);
	const translated = hindi && canTranslate;
	const root = useRef<HTMLElement>(null);
	const [failed, setFailed] = useState(false);
	const [position, setPosition] = useState<Position>(() =>
		validPosition(story, history.state?.position)
			? history.state.position
			: { id: story.id, paragraph },
	);
	const current = chapters.find((item) => item.id === position.id) ?? story;
	const next = chapters[chapters.indexOf(current) + 1];
	useLayoutEffect(() => {
		const article = root.current;
		if (!article) return;
		const blocks = Array.from(
			article.querySelectorAll<HTMLElement>("[data-paragraph]"),
		);
		let frame = 0;
		let lastTracked: Position | undefined;

		function locate() {
			const saved: unknown = history.state?.position;
			const target = validPosition(story, saved)
				? saved
				: { id: story.id, paragraph };
			const element = blocks.find(
				(block) => block.id === target.id + "-" + target.paragraph,
			);
			element?.scrollIntoView({ block: "start", behavior: "instant" });
		}
		function track() {
			const block =
				blocks.find(
					(item) =>
						item.getBoundingClientRect().bottom > window.innerHeight * 0.23,
				) ?? blocks.at(-1);
			const chapter = chapters.find(
				(item) => item.id === block?.dataset.chapter,
			);
			const number = Number(block?.dataset.paragraph);
			if (!chapter || !number) return;
			const previous = lastTracked;
			if (previous?.id === chapter.id && previous.paragraph === number) return;
			const anchor = { id: chapter.id, paragraph: number };
			lastTracked = anchor;
			history.replaceState({ ...history.state, position: anchor }, "");
			setPosition(anchor);
			remember(chapter, number).catch(() => setFailed(true));
		}
		function onScroll() {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				// Font reflow can dispatch scroll before ResizeObserver. In that case
				// restore the old anchor before attributing a new paragraph to the user.
				if (!restoreReflow()) track();
			});
		}
		function restore() {
			cancelAnimationFrame(frame);
			locate();
			track();
		}
		restore();
		// ResizeObserver sends an initial notification even without a resize.
		// A second restore there would undo a scroll made just after navigation.
		let { width, height } = article.getBoundingClientRect();
		let origin = article.offsetTop;
		function restoreReflow() {
			const rect = root.current?.getBoundingClientRect();
			if (!rect) return false;
			if (
				rect.width === width &&
				rect.height === height &&
				root.current?.offsetTop === origin
			)
				return false;
			origin = root.current?.offsetTop ?? origin;
			width = rect.width;
			height = rect.height;
			restore();
			return true;
		}
		const observer = new ResizeObserver(restoreReflow);
		observer.observe(article);
		if (article.parentElement) observer.observe(article.parentElement);
		window.addEventListener("resize", restore);
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => {
			observer.disconnect();
			window.removeEventListener("scroll", onScroll);
			window.removeEventListener("resize", restore);
			cancelAnimationFrame(frame);
		};
	}, [story, paragraph, chapters, large, hindi]);
	return (
		<>
			<ReaderToolbar>
				<a href={"/book/" + current.id} onClick={openLink}>
					{sourceLabel(current)}
				</a>
				<span>
					{prepared ? "EN · " : ""}¶ {position.paragraph}
				</span>
				{next && (
					<a
						onClick={(event) => {
							if (event.currentTarget.pathname !== location.pathname)
								return openLink(event);
							event.preventDefault();
							document.getElementById(next.id + "-1")?.scrollIntoView();
						}}
						href={"/source/" + next.id + "/1"}
					>
						Next chapter
					</a>
				)}
				<button
					className="pill"
					type="button"
					aria-label="Large text"
					aria-pressed={large}
					onClick={toggleSize}
				>
					Aa
				</button>
				<details className="reader-menu">
					<summary>Options</summary>
					<div className="reader-popover">
						{canTranslate ? (
							<button type="button" className="pill" onClick={switchText}>
								{translated ? "English" : "हिन्दी"}
							</button>
						) : (
							<span>English original only</span>
						)}
						<Report
							key={current.id + position.paragraph}
							story={current}
							paragraph={position.paragraph}
						/>
						<a href={"/mode/" + current.id} onClick={openLink}>
							Book Mode
						</a>
						<a href={mixed} onClick={openLink}>
							Return to discovery
						</a>
					</div>
				</details>
			</ReaderToolbar>
			{failed && <p role="status">Position could not be saved.</p>}
			<FollowNarration>
				<article ref={root}>
					<span className="label">
						{translated
							? "Hindi translation"
							: prepared
								? "English original"
								: "Original"}{" "}
						· {story.author}
					</span>
					<h1>{story.title}</h1>
					{isPrepared(current) && current.access === "complete" && (
						<div className="actions">
							<span className="fine">Selected passages</span>
							<a
								className="pill"
								href={
									"/volume/" + current.id + "/" + (current.sourceOrdinal ?? 0)
								}
								onClick={openLink}
							>
								Open full book here
							</a>
						</div>
					)}
					<Player story={current} layer="read" />
					{chapters.map((chapter) => (
						<section key={chapter.id}>
							<h2>{sourceLabel(chapter)}</h2>
							{(translated
								? (translations[chapter.id]?.passage ?? chapter.passage.en)
								: chapter.passage.en
							).map((line, i) => (
								<p
									lang={translated ? "hi" : "en"}
									key={chapter.id + i}
									data-chapter={chapter.id}
									data-source-block={
										isPrepared(chapter) ? chapter.sourceOrdinal : undefined
									}
									data-paragraph={i + 1}
									id={chapter.id + "-" + (i + 1)}
								>
									{chapter.format === "Quote" && chapter.quoteIndex === i ? (
										<mark>{line}</mark>
									) : (
										<SpokenLine
											line={line}
											block={
												isPrepared(chapter) ? chapter.sourceOrdinal : undefined
											}
										/>
									)}
								</p>
							))}
						</section>
					))}
					<h2>
						{story.access === "excerpt"
							? "End of available excerpt"
							: prepared
								? "End of selected passages"
								: "End of book"}
					</h2>
				</article>
			</FollowNarration>
			<div className="actions">
				<a className="pill" onClick={openLink} href={"/mode/" + current.id}>
					Book Mode
				</a>
				<a className="pill" onClick={openLink} href={mixed}>
					Return to discovery
				</a>
			</div>
		</>
	);
}
