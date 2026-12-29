import {
	Walkthrough,
	TourWelcome,
	useWalkthrough,
} from "../onboarding/Walkthrough";
import { mix, rememberCard } from "./mix";
import { rotate } from "./rotation";
import type { Selection } from "./prepared";
import { useArtwork } from "./useArtwork";
import { conserve } from "./buffer";
import { Recovery } from "../errors/Recovery";
import { useSelectionGuard } from "../useSelectionGuard";
import { ChevronUp, ChevronDown } from "lucide-react";
import {
	lazy,
	Suspense,
	useEffect,
	useEffectEvent,
	useState,
	useLayoutEffect,
	useRef,
	type PointerEvent,
} from "react";
import { isPrepared, type Story } from "@riffle/core/catalog";
import { GuestInvite } from "../account/GuestInvite";
import { account, live } from "../account/port";
import { changeCard, openLink } from "../navigation";
import { useActivity } from "../library/useActivity";

import { useRecallSlot, type RecallSlot } from "./useRecallSlot";
import { beginChange, cardPaint } from "./metrics";
import { useMedia } from "../useMedia";
import { PrivateCard, useCards, type Slot } from "./PrivateCard";
import { Card } from "./Card";
import { landingIndex, resolveDrag } from "./gestures";

const Recall = lazy(() =>
	import("../recall/Recall").then((m) => ({ default: m.Recall })),
);
// Optional desktop panels may still be downloading when the reader goes offline.
// Keep the card, navigation and queued saves available if either chunk fails.
const DiscoverAside = lazy(() =>
	import("./DiscoverAside").then(
		(m) => ({ default: m.DiscoverAside }),
		() => ({ default: () => <></> }),
	),
);
const BookDetails = lazy(() =>
	import("./BookDetails").then(
		(m) => ({ default: m.BookDetails }),
		() => ({ default: () => <></> }),
	),
);

type FeedProps = {
	discovery: boolean;
	feed: readonly Story[];
	feedWindow: Selection["window"] | undefined;
	index: number;
	saved: readonly Story[];
	likes: readonly string[];
	onLike: (story: Story) => void;
	onSave: (story: Story) => void;
	state: "idle" | "loading" | "ready" | "error";
	retry: () => void;
	revisit?: () => void;
};
export function Feed({
	discovery,
	feed: stories,
	feedWindow,
	index: anchorIndex,
	saved,
	likes,
	onLike,
	onSave,
	state,
	retry,
	revisit,
}: FeedProps) {
	const scroller = useRef<HTMLDivElement>(null);
	const current = useRef<HTMLDivElement>(null);
	const userScroll = useRef(false);
	const [coasting, setCoasting] = useState<number>();
	const lastSlide = useRef<HTMLDivElement | null>(null);
	const lastIndex = useRef(anchorIndex);
	const start = useRef<{
		x: number;
		y: number;
		pointer: number;
		excerpt: boolean;
	} | null>(null);
	const anchor = stories[anchorIndex];
	const { slots, available, failed, loaded, reload } = useCards(discovery);
	const returnTo = discovery && account?.owner ? history.state : null;
	const [filter, select] = useState(returnTo?.myBooks ? "My books" : "For you");
	const [personal, pick] = useState<string>(returnTo?.privateSlot ?? "");
	const restoring = !!personal && !loaded && !failed;
	const feed: (Story | RecallSlot | Slot)[] =
		filter === "My books"
			? slots.slice()
			: filter === "Classics" || !slots.length
				? [...stories]
				: mix(
						stories,
						rotate(slots, feedWindow?.seen ?? new Set()),
						feedWindow?.offset ?? 0,
					);
	const chosen =
		filter === "Classics"
			? undefined
			: (slots.find((s) => s.id === personal) ??
				(filter === "My books" ? slots[0] : undefined));
	// A reload while reading can restore a private card outside the new window.
	if (chosen && filter === "For you" && !feed.includes(chosen)) {
		const at = feed.indexOf(anchor!) + 1;
		feed.splice(at, "idea" in (feed[at] ?? {}) ? 1 : 0, chosen);
	}
	useEffect(() => {
		if (chosen && !restoring) rememberCard(chosen.owner, chosen.id);
	}, [chosen, restoring]);
	const review = useRecallSlot(
		discovery && !chosen && !restoring ? anchor : undefined,
		coasting !== undefined,
	);
	useActivity(
		discovery ? "discover" : "mode",
		review.active || chosen || restoring ? undefined : anchor,
	);
	// Only warm the shared reader code after a pause. Passage authorization
	// and text requests stay in the reader, never in the scrolling feed.
	useEffect(() => {
		if (
			conserve() ||
			!anchor ||
			!isPrepared(anchor) ||
			anchor.access !== "complete" ||
			review.active ||
			coasting !== undefined
		)
			return;
		const timer = window.setTimeout(() => {
			if (!document.hidden) void import("../reader/Volume").catch(() => {});
		}, 350);
		return () => window.clearTimeout(timer);
	}, [anchor, review.active, coasting]);
	// A recall is entered from its classic. Never put a private card between
	// them: private cards don't have a catalog anchor for review.enter().
	if (review.slot && anchor && filter !== "My books") {
		feed.splice(feed.indexOf(anchor) + 1, 0, review.slot);
	}
	const index = feed.indexOf(
		chosen ?? (review.active ? review.slot! : anchor!),
	);
	const slideId = feed[index]?.id;
	const previous = feed[index - 1],
		next = feed[index + 1];

	// Give the opening image a short head start on narrow connections.
	// Activating a neighbor always bypasses this delay.
	const [showNeighbors, setShowNeighbors] = useState(!discovery);
	useEffect(() => {
		if (showNeighbors) return;
		const timer = window.setTimeout(() => setShowNeighbors(true), 175);
		return () => window.clearTimeout(timer);
	}, [showNeighbors]);
	const margins = useMedia("(min-width: 960px) and (min-height: 580px)");
	const waiting = !next && state === "loading" && filter !== "My books";
	useLayoutEffect(() => {
		if (discovery && slideId) cardPaint(waiting);
	}, [discovery, slideId, waiting]);
	function upcoming(offset: number) {
		const item = feed[index + offset];
		if (
			!item ||
			coasting !== undefined ||
			!("bookId" in item) ||
			!isPrepared(item)
		)
			return;
		return item;
	}
	useArtwork(upcoming(2)?.bookId, upcoming(3)?.bookId);

	const tour = useWalkthrough(
		"discover",
		discovery && !!anchor && !review.active && !chosen && !restoring,
	);
	const desktopCard = useMedia("(min-width: 960px)");
	function go(item: Story | RecallSlot | Slot | undefined, fromScroll = false) {
		if (!item) return;
		if (item !== anchor) tour.complete("browse");
		if (discovery) beginChange();
		userScroll.current = fromScroll;
		setCoasting(undefined);
		if ("idea" in item) {
			// Keep pagination anchored to the preceding classic on jumps and flings.
			const before = feed[feed.indexOf(item) - 1];
			if (before && "bookId" in before && before !== anchor) changeCard(before);
			pick(item.id);
			if (review.active) review.leave(true);
			return;
		}
		pick("");
		if ("recallStory" in item) {
			review.enter();
		} else {
			if (review.slot) {
				review.leave(stories.indexOf(item) > anchorIndex);
			}
			if (item !== anchor) changeCard(item);
		}
	}
	useLayoutEffect(() => {
		if (
			review.active ||
			current.current?.parentElement?.contains(document.activeElement)
		) {
			scroller.current?.closest("main")?.focus({ preventScroll: true });
		}
	}, [review.active]);
	const onScrollStep = useEffectEvent((destination: number) => {
		if (destination !== index) go(feed[destination], true);
		else {
			userScroll.current = false;
			setCoasting(undefined);
		}
	});
	useLayoutEffect(() => {
		const rail = scroller.current,
			slide = current.current;
		if (!rail || !slide || !slideId) return;
		const old = lastSlide.current;
		const step = Math.sign(index - lastIndex.current);
		lastIndex.current = index;
		lastSlide.current = slide;
		if (old === slide && userScroll.current) return;
		const direction =
			old === slide.previousElementSibling
				? 1
				: old === slide.nextElementSibling
					? -1
					: 0;
		const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
		// Let the covers unfold independently of the controls.
		if (old && step && !reduced) {
			const element = slide.querySelector(".desktop-actions");
			if (element) {
				element.animate(
					[{ transform: `translateY(${step * 12}px)` }, { transform: "none" }],
					{
						duration: 400,
						// Motion spring sampled with duration 0.4s and bounce 0.2.
						easing:
							"linear(0, 0.1873, 0.4978, 0.7484, 0.9025, 0.9795, 1.0091, 1.0152, 1.0123, 1.0076, 1.0038, 1.0015, 1)",
					},
				);
				element.animate(
					{ opacity: [0, 1] },
					{ duration: 180, easing: "ease-out" },
				);
			}
		}
		if (old && direction && !userScroll.current && !reduced) {
			slide.firstElementChild?.animate(
				[
					{ transform: "translateY(" + direction * 24 + "px)", opacity: 0.86 },
					{ transform: "translateY(0)", opacity: 1 },
				],
				{ duration: 185, easing: "cubic-bezier(.2,.75,.3,1)" },
			);
		}
		userScroll.current = false;
		if (Math.abs(rail.scrollTop - slide.offsetTop) > 1)
			rail.scrollTop = slide.offsetTop;
		start.current = null;
	}, [index, slideId]);
	useLayoutEffect(() => {
		const rail = scroller.current;
		if (!rail) return;
		let timer: number | undefined;
		// WebKit can emit scrollend between the wheel delta and the start
		// of snap momentum. Wait for a quiet interval before recording a visit.
		const supportsEnd = "onscrollend" in rail;
		function settle() {
			window.clearTimeout(timer);
			timer = window.setTimeout(() => {
				if (!rail) return;
				if (userScroll.current) onScrollStep(landingIndex(rail));
				else {
					// Focus restoration and layout shifts must never register a visit.
					const slide = current.current;
					if (slide && rail.children[landingIndex(rail)] !== slide)
						rail.scrollTop = slide.offsetTop;
				}
			}, 120);
		}
		function track() {
			if (!rail) return;
			window.clearTimeout(timer);
			if (userScroll.current) setCoasting(landingIndex(rail));
			if (!supportsEnd) settle();
		}
		function keyboard(event: KeyboardEvent) {
			if (
				!event.defaultPrevented &&
				["PageUp", "PageDown", " ", "Home", "End"].includes(event.key) &&
				!(event.target instanceof HTMLTextAreaElement)
			)
				userScroll.current = true;
		}
		rail.addEventListener("keydown", keyboard);
		rail.addEventListener("scroll", track, { passive: true });
		rail.addEventListener("scrollend", settle);
		return () => {
			rail.removeEventListener("keydown", keyboard);
			rail.removeEventListener("scroll", track);
			rail.removeEventListener("scrollend", settle);
			window.clearTimeout(timer);
		};
	}, []);

	useSelectionGuard(start);
	function begin(event: PointerEvent<HTMLDivElement>) {
		start.current = null;
		if (event.pointerType === "touch") userScroll.current = true;
		if (
			!event.isPrimary ||
			event.button !== 0 ||
			event.clientX < 24 ||
			event.clientX > innerWidth - 24
		)
			return;
		if (
			!(event.target instanceof Element) ||
			event.target.closest(
				"a,button,input,select,textarea,[contenteditable]",
			) ||
			window.getSelection()?.toString()
		)
			return;
		const excerpt = !!event.target.closest(
			"[data-active='true'] .card :is(h1,.setup,.art)",
		);
		const selecting =
			event.pointerType === "mouse" && event.target.closest("h1,.setup");
		// A drag from the gutter can otherwise select the entire card.
		if (event.pointerType === "mouse" && !selecting) event.preventDefault();
		start.current = {
			x: event.clientX,
			y: event.clientY,
			pointer: event.pointerId,
			excerpt,
		};
		if (!selecting) event.currentTarget.setPointerCapture(event.pointerId);
	}
	function finish(event: PointerEvent<HTMLDivElement>) {
		const origin = start.current;
		start.current = null;
		if (
			!origin ||
			origin.pointer !== event.pointerId ||
			window.getSelection()?.toString()
		)
			return;
		const direction = resolveDrag(
			event.clientX - origin.x,
			event.clientY - origin.y,
		);
		const tap =
			origin.excerpt &&
			Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < 8;
		if ((tap || direction === "expand") && chosen)
			current.current
				?.querySelector<HTMLElement>(".continue .primary")
				?.click();
		else if (tap || direction === "expand")
			current.current
				?.querySelector<HTMLAnchorElement>('a.primary[href^="/read/"]')
				?.click();
		else if (direction === "next") go(next);
		else if (direction === "previous") go(previous);
	}

	return (
		<>
			{live && tour.invite && <GuestInvite dismiss={tour.dismiss} />}
			{available && (
				<fieldset className="source-tabs" aria-label="Discover from">
					{["For you", "My books", "Classics"].map((label) => (
						<button
							key={label}
							type="button"
							aria-pressed={filter === label}
							onClick={() => {
								pick("");
								select(label);
								if (review.active) review.leave(false);
							}}
						>
							{label}
						</button>
					))}
				</fieldset>
			)}
			<div
				className="rail"
				ref={scroller}
				onWheel={(event) => {
					if (!event.ctrlKey && Math.abs(event.deltaY) > Math.abs(event.deltaX))
						userScroll.current = true;
				}}
				onPointerDown={begin}
				onPointerUp={finish}
				onPointerCancel={() => {
					start.current = null;
				}}
			>
				{!restoring &&
					!feed.length &&
					filter === "My books" &&
					(failed ? (
						<Recovery
							title="Couldn’t load your cards"
							message="Check your connection or open a book from your library."
							retry={{ label: "Try again", run: reload }}
							destination={{ href: "/library", label: "View library" }}
						/>
					) : (
						<div className="private-empty">
							Your private cards will appear here.
							<a href="/library" onClick={openLink}>
								View library
							</a>
						</div>
					))}
				{feed.map((story, i) => {
					// Keep native snap targets in the rail without mounting every card,
					// audio player or image. Only paint extra neighbors during a fling.
					if (
						Math.abs(i - index) > 1 &&
						(coasting === undefined || Math.abs(i - coasting) > 2)
					)
						return (
							<div className="snap-space" key={story.id} aria-hidden="true" />
						);
					const active = !restoring && i === index;
					return (
						<div
							className="slide"
							ref={active ? current : null}
							key={story.id}
							aria-hidden={!active}
							inert={!active}
							data-active={active}
						>
							{"idea" in story ? (
								<PrivateCard
									slot={story}
									active={active}
									myBooks={filter === "My books"}
								/>
							) : "recallStory" in story ? (
								<Suspense fallback={<div role="status">Loading review…</div>}>
									<Recall
										story={story.recallStory}
										active={active}
										later={() => (next ? go(next) : review.leave(true))}
									/>
								</Suspense>
							) : (
								<Card
									discovery={discovery}
									showArtwork={active || showNeighbors}
									nextId={active ? upcoming(1)?.id : undefined}
									story={story}
									active={active}
									liked={likes.includes(story.id)}
									saved={saved.includes(story)}
									onLike={() => onLike(story)}
									onSave={() => {
										onSave(story);
										if (!saved.includes(story)) tour.complete("save");
									}}
									onRead={() => {
										if (isPrepared(story) && story.access === "complete")
											tour.complete("browse", "open");
										else tour.complete("browse", "open", "turn");
									}}
								/>
							)}
							{active &&
								tour.step &&
								(tour.welcome ? (
									<TourWelcome start={tour.start} skip={tour.skip} />
								) : (
									<Walkthrough
										step={tour.step}
										number={tour.number}
										mobile={!desktopCard}
										skip={tour.skip}
									/>
								))}
							{discovery && margins && !("recallStory" in story) && (
								<Suspense fallback={<div hidden className="book-details" />}>
									<BookDetails story={story} />
									{active && (
										<DiscoverAside stories={feed} index={index} go={go} />
									)}
								</Suspense>
							)}
						</div>
					);
				})}
			</div>
			<div className="pager">
				<button
					className="circle"
					type="button"
					data-step="previous"
					aria-label="Previous story"
					disabled={!previous}
					onClick={() => go(previous)}
				>
					<ChevronUp />
				</button>
				{!next &&
					(filter === "My books" || state === "ready" || waiting) &&
					(state === "ready" && revisit && filter !== "My books" ? (
						<button type="button" className="pill" onClick={revisit}>
							Revisit cards
						</button>
					) : (
						<span className="feed-status" role="status">
							{waiting ? "Loading…" : "End"}
						</span>
					))}
				{state === "error" && filter !== "My books" ? (
					<button type="button" className="pill" onClick={retry}>
						Retry feed
					</button>
				) : null}
				<button
					className="circle"
					type="button"
					data-step="next"
					aria-label="Next story"
					disabled={!next}
					onClick={() => go(next)}
				>
					<ChevronDown />
				</button>
			</div>
		</>
	);
}
