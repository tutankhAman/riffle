import { PdfFigure } from "./PdfFigure";
import { Recovery } from "../errors/Recovery";
import { Walkthrough, useWalkthrough } from "../onboarding/Walkthrough";

import { ReaderTour } from "./ReaderTour";
import { Pico } from "../pico/Pico";
import { PassageTools } from "../notes/PassageTools";
import { useNotes } from "../notes/store";
import { localWrites, useSession } from "../library/session";
import {
	discoverLanguage,
	languageTag,
	narrationLanguages,
} from "@riffle/core/languages";
import { ReaderLoader } from "./ReaderLoader";
import { phoneQuery, useMedia } from "../useMedia";
import {
	useCallback,
	useMemo,
	useState,
	useEffect,
	useLayoutEffect,
	useRef,
	useEffectEvent,
} from "react";
import {
	ArrowLeft,
	ChevronLeft,
	ChevronRight,
	Maximize,
	Minimize,
	Headphones,
	BookOpen,
} from "lucide-react";

import { BookPlayer } from "../narration/BookPlayer";
import {
	FollowNarration,
	SpokenLine,
	TranslatedLine,
} from "../narration/Spoken";
import { back, openLink } from "../navigation";
import { getBookmark, privatePosition, type ReadingBook } from "./bookmark";
import { usePreferences } from "./Preferences";
import {
	frameExcerpt,
	firstPosition,
	readingBounds,
	reveal,
	turnWidth,
	type Location,
} from "./pages";
import { ChapterMenu } from "./ChapterMenu";
import { BookPosition } from "./BookPosition";
import { useChapterTimeline } from "./useChapterTimeline";
import { useTranslation } from "./useTranslation";
import { useBook } from "./useBook";
import { usePageGestures } from "./usePageGestures";
import { useReading } from "./useReading";
import "./volume.css";

type Props = {
	story: ReadingBook;
	initial: number;
	noteId?: string | undefined;
	offset?: number;
	quoteLength?: number;
	intent?: "resume" | "listen" | "card" | undefined;
};
export default function Volume(props: Props) {
	return props.noteId ? <NoteOpening {...props} /> : <Pages {...props} />;
}
function NoteOpening(props: Props) {
	const notebook = useNotes();
	if (!notebook) return <ReaderLoader />;
	const { story } = props;
	const note = notebook.notes.find(
		(n) =>
			n.id === props.noteId &&
			n.book === story.bookId &&
			n.edition === story.editionId &&
			("owner" in story || n.block === props.initial),
	);
	if (!note)
		return (
			<div className="recovery-stage">
				<Recovery
					title="This note is unavailable"
					art="book"
					message="We couldn’t find this note on this device or in this edition."
					retry={{ label: "Back", run: back }}
					destination={{ href: "/library", label: "My library" }}
				/>
			</div>
		);
	return (
		<Pages
			{...props}
			initial={note.block}
			offset={note.start}
			quoteLength={note.end - note.start}
			intent="card"
		/>
	);
}
function Pages({
	story,
	initial,
	noteId,
	offset = 0,
	quoteLength = 0,
	intent,
}: Props) {
	const phone = useMedia(phoneQuery);
	const [tour, setTour] = useState(
		() => new URLSearchParams(location.search).get("preview") === "reader",
	);
	const closeTour = useCallback(() => {
		setTour(false);
	}, []);

	const [opening] = useState(() => {
		if ("owner" in story)
			return intent === "card"
				? { ordinal: initial, offset }
				: (privatePosition(story) ?? { ordinal: 0, offset: 0 });
		const saved =
			intent === "listen" || intent === "resume"
				? getBookmark(story)
				: undefined;
		return {
			ordinal: initial,
			offset: saved?.ordinal === initial ? saved.offset : offset,
		};
	});
	const fromCard = intent === "card";
	const framing = useRef(fromCard);
	const [trim, setTrim] = useState(fromCard ? 0 : opening.offset);
	const [place, setPlace] = useState(opening);
	const point = useRef(opening);
	const audioPoint = useRef<Location | null>(null);
	const bookLocale =
		"owner" in story && story.language !== "other" ? story.language : undefined;
	const [resumeAudio, setResumeAudio] = useState(intent === "listen");
	const [consent, allow] = useState(false);
	const [paused, pause] = useState(false);
	const [playing, play] = useState(false);
	const [detached, setDetached] = useState(false);
	const turnVersion = useRef(0);
	function detach(value: boolean) {
		turnVersion.current++;
		setDetached(value);
	}
	const [session, reset] = useState(0);
	const [controlsHidden, hide] = useState(false);
	const [full, fullscreen] = useState(false);
	const text = useRef<HTMLElement>(null);
	const audioControl = useRef<{ pause: () => void }>(null);
	const root = useRef<HTMLDivElement>(null);
	const { data, load, failed, retry } = useBook(
		story,
		fromCard ? Math.max(0, opening.ordinal - 6) : opening.ordinal,
	);
	const taste = useSession().data.taste;
	const voice = taste.readerVoice ?? "girish";
	const preferred =
		taste.narrationLocale ??
		taste.discoverLocale ??
		(taste.hindi ? "hi" : undefined);
	const translation = useTranslation(
		story,
		data,
		text,
		"owner" in story && story.language === "other"
			? undefined
			: (bookLocale ?? "en"),
		noteId ? undefined : preferred,
		() => {
			setResumeAudio(playing && !paused);
			audioPoint.current = null;
		},
	);
	const { lines, language: locale } = translation;
	const { prefs, style, panel } = usePreferences(
		translation.control,
		false,
		locale && import.meta.env?.VITE_RIFFLE_READER_ONLY !== "true"
			? {
					locale,
					value: voice,
					pause() {
						setResumeAudio(false);
						audioControl.current?.pause();
					},
				}
			: undefined,
	);
	const paged = prefs.mode === "page";
	const { moved, heard } = useReading(
		story,
		data,
		point,
		text,
		intent === "card" ? (noteId ? -1 : initial) : undefined,
	);
	const [end, setEnd] = useState(false);
	const [atStart, setStart] = useState(true);

	const pending = useRef(false);
	const first = data?.blocks[0]?.ordinal;
	const chapter = data?.contents
		.filter((c) => c.ordinal <= place.ordinal)
		.at(-1);
	const more =
		data?.contents.find((c) => c.ordinal > place.ordinal)?.ordinal ??
		data?.total ??
		0;
	const next = data?.next;
	const [speech, speak] = useState<Location>();
	const timeline = useChapterTimeline(
		story,
		data,
		speech?.ordinal,
		!!translation.locale,
	);
	const onBlock = useCallback((ordinal: number, offset: number) => {
		const at = { ordinal, offset };
		point.current = at;
		audioPoint.current = at;
		speak(at);
	}, []);
	const followWord = useCallback(
		(ordinal: number, offset: number) => {
			const el = text.current;
			if (el && !scrollIntent.current)
				reveal(el, { ordinal, offset }, paged, true, true);
		},
		[paged],
	);
	const scrollIntent = useRef(false);
	const scrollAnchor = useRef(0);
	const pageAnimation = useRef<Animation | null>(null);
	const backward = useRef<number | null>(null);
	function remember(at: Location) {
		framing.current = false;
		if (at.ordinal !== place.ordinal || at.offset !== place.offset)
			setPlace(at);
		if (!playing || paused) point.current = at;
	}
	function check() {
		const el = text.current;
		if (!el || !data) return;
		const remain = paged
			? el.scrollWidth - el.clientWidth - el.scrollLeft
			: el.scrollHeight - el.clientHeight - el.scrollTop;
		setEnd(remain < 2 && next === null);
		setStart((paged ? el.scrollLeft : el.scrollTop) < 2);
		if (
			next != null &&
			!failed &&
			!pending.current &&
			remain < (paged ? turnWidth(el) : el.clientHeight) * 2.1
		) {
			pending.current = true;
			load({ start: next, append: true });
		}
	}
	const measure = useEffectEvent(() => {
		const el = text.current;
		if (!el) return;
		const paper = el.parentElement!;
		paper.toggleAttribute(
			"data-pico-margin",
			paper.clientWidth - el.offsetWidth >= 440,
		);
		scrollIntent.current = false;
		const anchor =
			detached || (playing && !prefs.follow) ? place : point.current;
		if (
			backward.current !== null &&
			first !== undefined &&
			first < backward.current
		) {
			reveal(el, { ordinal: backward.current, offset: 0 }, paged);
			if (paged) el.scrollLeft = Math.max(0, el.scrollLeft - turnWidth(el));
			else
				el.scrollTop = Math.max(
					0,
					el.scrollTop - readingBounds(el, true).height * 0.88,
				);
			backward.current = null;
			moved();
			remember(firstPosition(el) ?? anchor);
		} else if (framing.current && el.querySelector(".card-excerpt")) {
			frameExcerpt(el, paged);
			if (paged) reveal(el, opening, true);
		} else reveal(el, anchor, paged);
		check();
	});
	useLayoutEffect(() => {
		if (first === undefined) return;
		const el = text.current;
		if (!el) return;
		measure();
		const observer = new ResizeObserver(() => {
			measure();
		});
		observer.observe(el);
		observer.observe(el.parentElement!);
		// WebKit can finish swapping the reader font without a loadingdone
		// event. Reframe the opening passage before the user starts scrolling.
		let active = true;
		if (
			framing.current &&
			document.fonts.status === "loading" &&
			getComputedStyle(el).getPropertyValue("--bar-height")
		) {
			void document.fonts.ready.then(() => {
				if (active && framing.current && !scrollIntent.current) measure();
			});
		}
		const fonts = () => measure();
		document.fonts.addEventListener("loadingdone", fonts);
		return () => {
			active = false;
			observer.disconnect();
			document.fonts.removeEventListener("loadingdone", fonts);
		};
	}, [first, prefs, trim, lines]);
	const checkLoadedWindow = useEffectEvent(check);
	useLayoutEffect(() => {
		pending.current = false;
		if (!text.current || !data) return;
		checkLoadedWindow();
	}, [data]);
	function show(at: Location) {
		framing.current = false;
		const el = text.current;
		if (!el) return;
		if (!data?.blocks.some((b) => b.ordinal === at.ordinal)) {
			setTrim(0);
			load({ start: at.ordinal, append: false });
		} else {
			if (at.ordinal === first && at.offset < trim) setTrim(at.offset);
			scrollIntent.current = false;
			reveal(el, at, paged, true);
		}
		setPlace(at);
	}
	const showSpeech = useEffectEvent(show);
	useLayoutEffect(() => {
		if (speech && prefs.follow && !detached) showSpeech(speech);
	}, [speech, prefs.follow, detached]);
	function jump(ordinal: number, returnToStory = false) {
		framing.current = returnToStory;
		setResumeAudio(false);
		reset((n) => n + 1);
		speak(undefined);
		play(false);
		detach(false);
		audioPoint.current = null;
		point.current = returnToStory ? opening : { ordinal, offset: 0 };
		setPlace(point.current);
		setTrim(0);
		moved();
		if (returnToStory) {
			if (first === ordinal && text.current) {
				scrollIntent.current = false;
				frameExcerpt(text.current, paged);
				if (paged) reveal(text.current, opening, true);
				check();
			} else load({ start: ordinal, append: false });
			return;
		}
		if (ordinal === first && text.current) {
			text.current.scrollTo(0, 0);
			check();
		} else load({ start: ordinal, append: false });
	}
	const guide = useWalkthrough(
		fromCard ? "passage" : "reader",
		!!data &&
			!tour &&
			intent !== "listen" &&
			!noteId &&
			!playing &&
			!location.search.includes("preview=reader"),
	);
	const quiet = controlsHidden && !guide.step;
	function turn(dir: number) {
		const el = text.current;
		if (!el || first === undefined || !data) return;
		const current = paged ? el.scrollLeft : el.scrollTop;
		if (dir < 0 && current < 2) {
			framing.current = false;
			if (trim > 0) {
				if (playing) detach(true);
				setTrim(0);
				point.current = { ordinal: first, offset: 0 };
				setPlace(point.current);
				moved();
				return;
			}
			if (first > 0) {
				if (playing) detach(true);
				backward.current = first;
				load({ start: Math.max(0, first - 12), append: false });
			}
			return;
		}
		if (dir > 0 && end) return;
		pageAnimation.current?.cancel();
		scrollIntent.current = false;
		if (paged) {
			const step = turnWidth(el);
			el.scrollLeft = (Math.round(current / step) + dir) * step;
		} else {
			// Keep the same step when the bars fade between a turn and its reverse.
			const height = readingBounds(el, true).height;
			el.scrollTop = current + dir * Math.round(height * 0.9);
		}
		if ((paged ? el.scrollLeft : el.scrollTop) === current) return;
		guide.complete("turn");
		const at = firstPosition(el);
		if (at) {
			remember(at);
			moved(!playing || paused);
		}
		if (playing) {
			// Let a paused manual bookmark reach local storage before showing the return action.
			if (paused) {
				const turn = ++turnVersion.current;
				void localWrites().then(() => {
					if (turn === turnVersion.current) detach(true);
				});
			} else detach(true);
		}
		check();
		if (
			prefs.animation !== "none" &&
			!matchMedia("(prefers-reduced-motion: reduce)").matches
		) {
			const slide = prefs.animation === "slide";
			pageAnimation.current = el.animate(
				[
					{
						opacity: slide ? 0.82 : 0.55,
						transform: slide
							? `translate${paged ? "X" : "Y"}(${dir * 8}px)`
							: "none",
					},
					{ opacity: 1, transform: "none" },
				],
				{ duration: 150, easing: "ease-out" },
			);
		}
	}
	function captureScroll(savePosition = false) {
		if (!text.current || paged) return;
		if (!scrollIntent.current) {
			scrollAnchor.current = text.current.scrollTop;
			return;
		}
		const el = text.current;
		if (Math.abs(el.scrollTop - scrollAnchor.current) >= 8)
			guide.complete("turn");
		if (phone) {
			const top = Math.max(
				0,
				Math.min(el.scrollTop, el.scrollHeight - el.clientHeight),
			);
			const delta = top - scrollAnchor.current;
			if (Math.abs(delta) >= 8 || top === 0) {
				hide(delta > 0);
				scrollAnchor.current = top;
			}
		}
		const at = firstPosition(text.current);
		if (at) {
			remember(at);
			moved(savePosition);
			if (playing) detach(true);
		}
	}
	const key = useEffectEvent((e: KeyboardEvent) => {
		if (
			e.defaultPrevented ||
			e.altKey ||
			e.metaKey ||
			e.ctrlKey ||
			document.querySelector("dialog[open],.volume [aria-expanded=true]")
		)
			return;
		if (e.key === "Escape" && window.getSelection()?.isCollapsed === false) {
			window.getSelection()?.removeAllRanges();
			return;
		}
		if (e.key === "Escape") {
			const prompt = document.querySelector<HTMLDetailsElement>(
				".private-audio[open]:not([hidden])",
			);
			if (prompt) prompt.open = false;
			else back();
			return;
		}
		if (
			e.target instanceof HTMLElement &&
			e.target.closest("input,select,textarea,button,a") &&
			e.key !== "ArrowRight" &&
			e.key !== "ArrowLeft"
		)
			return;
		if (
			e.target instanceof HTMLElement &&
			e.target.closest("input,select,textarea")
		)
			return;
		if (!paged && ["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
			e.preventDefault();
			manual();
			const el = text.current;
			if (el)
				el.scrollTop =
					e.key === "Home"
						? 0
						: e.key === "End"
							? el.scrollHeight
							: el.scrollTop +
								(e.key === "ArrowDown" ? 1 : -1) * prefs.size * prefs.line * 2;
			// The reader can close before the browser dispatches the scroll event.
			captureScroll(true);
			check();
			return;
		}
		if (
			["ArrowLeft", "PageUp", "ArrowRight", "PageDown", " "].includes(e.key)
		) {
			e.preventDefault();
			turn(["ArrowLeft", "PageUp"].includes(e.key) || e.shiftKey ? -1 : 1);
		}
	});
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => key(e);
		const onFull = () => fullscreen(!!document.fullscreenElement);
		window.addEventListener("keydown", onKey);
		document.addEventListener("fullscreenchange", onFull);
		return () => {
			window.removeEventListener("keydown", onKey);
			document.removeEventListener("fullscreenchange", onFull);
		};
	}, []);
	const excerpt =
		intent === "card" && !noteId && !("owner" in story)
			? story.passage.continuation
			: undefined;
	// The visible highlight and recall notes must use the same source range.
	// Opening an unrelated note also highlights text, but never creates a card.
	const cardRange = useCallback(
		(ordinal: number) => {
			if (
				!excerpt?.start ||
				excerpt.block === undefined ||
				ordinal < initial ||
				ordinal > excerpt.block
			)
				return;
			return {
				from: ordinal === initial ? opening.offset : 0,
				to:
					ordinal === excerpt.block
						? Math.max(0, (excerpt.offset ?? 0) - 1)
						: Infinity,
			};
		},
		[excerpt, initial, opening.offset],
	);
	// Reuse the laid-out text when controls or the visible position change.
	const paragraphs = useMemo(
		() =>
			data?.blocks.flatMap((b, i) => {
				const translated = lines.get(b.ordinal);
				const cut =
					!translated && i === 0
						? Math.min(trim, Math.max(0, b.text.length - 1))
						: 0;
				const heading =
					!cut &&
					(i === 0
						? data.contents.some((c) => c.ordinal === b.ordinal)
						: data.blocks[i - 1]?.chapter !== b.chapter);
				return [
					heading ? (
						<h2
							data-heading={b.ordinal}
							lang={
								lines.has(b.chapter) && translation.locale
									? languageTag(translation.locale)
									: undefined
							}
							key={"chapter" + b.ordinal}
						>
							{lines.get(b.chapter)?.text ?? b.chapter}
						</h2>
					) : null,
					"owner" in story && story.pdf && story.blocks[b.ordinal]?.page ? (
						<PdfFigure
							key={"pdf" + b.ordinal}
							page={story.blocks[b.ordinal]!.page!}
						/>
					) : null,
					<p
						key={b.ordinal}
						data-volume={b.ordinal}
						data-trim={cut}
						data-source-length={translated ? b.text.length : undefined}
						lang={
							translated && translation.locale
								? languageTag(translation.locale)
								: undefined
						}
					>
						{translated ? (
							<TranslatedLine line={translated.text} block={b.ordinal} />
						) : (
							<SpokenLine
								line={b.text}
								block={b.ordinal}
								trimStart={cut}
								excerpt={
									quoteLength && b.ordinal === initial
										? { from: opening.offset, to: opening.offset + quoteLength }
										: cardRange(b.ordinal)
								}
							/>
						)}
					</p>,
				];
			}),
		[
			data,
			story,
			lines,
			translation.locale,
			trim,
			cardRange,
			initial,
			opening.offset,
			quoteLength,
		],
	);
	// Estimate the unread part of this chapter even when its last window has not loaded.
	const minutes =
		data && chapter
			? Math.max(
					1,
					Math.ceil(
						(data.next !== null && more > data.next && chapter.characters
							? (chapter.characters * (more - place.ordinal)) /
								Math.max(1, more - chapter.ordinal)
							: data.blocks
									.filter((b) => b.ordinal >= place.ordinal && b.ordinal < more)
									.reduce((sum, b) => sum + b.text.length, 0) - place.offset) /
							1250,
					),
				)
			: 0;
	function manual() {
		scrollIntent.current = true;
	}
	const gestures = usePageGestures(paged, quiet, turn, () =>
		hide((value) => !value),
	);
	if (failed && !data)
		return (
			<div className="recovery-stage">
				<Recovery
					title="This section is unavailable"
					message="Check your connection and try loading this section again."
					retry={{ label: "Retry", run: retry }}
					destination={{ href: "/library", label: "My library" }}
				/>
			</div>
		);
	return (
		<FollowNarration
			onWord={prefs.follow && !detached ? followWord : undefined}
		>
			<div
				className="volume"
				style={style}
				ref={root}
				data-quiet={quiet}
				{...gestures}
			>
				<div
					className="volume-bar"
					onClick={(event) => {
						// The expanded player remains interactive while the bars are hidden.
						if (quiet && event.target !== event.currentTarget) hide(false);
					}}
				>
					<button
						type="button"
						className="volume-icon"
						aria-label="Back"
						onClick={back}
					>
						<ArrowLeft />
						{fromCard && guide.step === "turn" && (
							<span className="tour-back-label">Back to feed</span>
						)}
					</button>
					<ChapterMenu
						contents={
							translation.locale
								? data?.contents.map((c) => ({
										...c,
										chapter: lines.get(c.chapter)?.text ?? c.chapter,
									}))
								: data?.contents
						}
						current={chapter?.ordinal ?? 0}
						fromCard={fromCard}
						jump={jump}
					/>
					<a
						className="volume-name"
						onClick={openLink}
						href={"owner" in story ? "/imports" : "/book/" + story.id}
						aria-label={story.title}
					>
						{prefs.titles ? <span>{story.title}</span> : <BookOpen />}
					</a>
					{!phone && translation.picker}
					{translation.permission}
					{locale && "owner" in story && (
						<details
							className="private-audio"
							open={(intent === "listen" && !consent) || undefined}
							hidden={consent}
						>
							<summary>
								<Headphones /> <span>Listen with AI</span>
							</summary>
							<div>
								{!story.canGenerate && (
									<p>
										This server can only play previously generated recordings.
									</p>
								)}
								<p>Listen in {narrationLanguages[locale]}</p>
								<label>
									<input
										type="checkbox"
										checked={consent}
										onChange={(e) => allow(e.target.checked)}
									/>{" "}
									I have narration rights and agree to send requested passages
									to Sarvam for narration and translation when needed. Audio
									stays in my private library.
								</label>
							</div>
						</details>
					)}
					{locale &&
						import.meta.env?.VITE_RIFFLE_READER_ONLY !== "true" &&
						(!("owner" in story) || consent) &&
						(data || speech) && (
							<BookPlayer
								control={audioControl}
								chapter={timeline}
								translated={!!translation.locale}
								locateSpeech={translation.locateSpeech}
								{...("owner" in story ? { privateReader: story.owner } : {})}
								locale={locale}
								voice={voice}
								key={locale + ":" + voice + ":" + session}
								story={story}
								firstBlock={initial}
								autoPlay={resumeAudio}
								currentBlock={() => point.current.ordinal}
								currentOffset={() => point.current.offset}
								currentText={() =>
									data?.blocks.find((b) => b.ordinal === point.current.ordinal)
										?.text ?? ""
								}
								onActiveChange={(active, isPaused) => {
									play(active);
									pause(isPaused);
									if (!active) {
										detach(false);
										speak(undefined);
									}
								}}
								onHeard={heard}
								onBlock={onBlock}
								onProgress={(ordinal, offset) => {
									point.current = { ordinal, offset };
									audioPoint.current = point.current;
									moved();
								}}
							/>
						)}
					{panel}
					{document.fullscreenEnabled && (
						<button
							type="button"
							className="volume-icon volume-full"
							aria-label={full ? "Exit fullscreen" : "Fullscreen"}
							onClick={() => {
								void (
									full
										? document.exitFullscreen()
										: root.current?.requestFullscreen()
								)?.catch(() => {});
							}}
						>
							{full ? <Minimize /> : <Maximize />}
						</button>
					)}
				</div>
				<div className="volume-paper" data-mode={prefs.mode}>
					{data ? (
						<article
							className="volume-text"
							lang={
								"owner" in story
									? bookLocale === "od"
										? "or"
										: bookLocale
									: "en"
							}
							ref={text}
							data-mode={prefs.mode}
							aria-label={story.title}
							onWheel={(event) => {
								manual();
								if (!paged && Math.abs(event.deltaY) >= 8 && phone)
									hide(event.deltaY > 0);
							}}
							onPointerDown={manual}
							onScroll={() => {
								captureScroll();
								check();
							}}
						>
							{paragraphs}
							{next === null && (
								<div className="volume-finish">End of book</div>
							)}
						</article>
					) : (
						!failed && <ReaderLoader />
					)}
					{translation.notice}
					{failed && (
						<div className="volume-error" role="alert">
							This section is unavailable.{" "}
							<button type="button" onClick={retry}>
								Retry
							</button>
						</div>
					)}
					{playing && speech && (detached || !prefs.follow) && (
						<button
							type="button"
							className="volume-return"
							onClick={() => {
								detach(false);
								show(audioPoint.current ?? speech);
							}}
						>
							<Headphones />
							Return to narration
						</button>
					)}
					<Pico
						language={locale ?? discoverLanguage(taste)}
						story={story}
						article={text}
						data={data}
						jump={jump}
						pause={() => audioControl.current?.pause()}
						quiet={quiet}
						narrating={playing && !paused}
						touring={tour || !!guide.step}
					/>
				</div>
				{guide.step && (
					<Walkthrough
						step={guide.step}
						number={guide.number}
						mobile={phone}
						paged={paged}
						skip={guide.skip}
					/>
				)}
				<div className="volume-footer" inert={quiet}>
					<button
						type="button"
						aria-label="Previous page"
						className="volume-icon"
						disabled={!data || (!first && !trim && atStart)}
						onClick={() => turn(-1)}
					>
						<ChevronLeft />
					</button>
					{data && (
						<PassageTools
							cardRange={cardRange}
							article={text}
							data={data}
							story={story}
							preferred={translation.locale ?? preferred}
							pause={() => audioControl.current?.pause()}
							showBars={() => hide(false)}
						/>
					)}
					<BookPosition
						data={data}
						place={place}
						prefs={prefs}
						minutes={minutes}
						end={end}
						storyStart={fromCard ? opening : undefined}
						storyEnd={
							excerpt?.block === undefined
								? undefined
								: { ordinal: excerpt.block, offset: excerpt.offset ?? 0 }
						}
						onReturn={() => jump(Math.max(0, opening.ordinal - 6), true)}
					/>
					<button
						type="button"
						aria-label="Next page"
						className="volume-icon"
						disabled={!data || end}
						onClick={() => turn(1)}
					>
						<ChevronRight />
					</button>
				</div>
				{data && tour && (
					<ReaderTour
						key={phone ? "phone" : "desktop"}
						phone={phone}
						paged={paged}
						close={closeTour}
					/>
				)}
			</div>
		</FollowNarration>
	);
}
