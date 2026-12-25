import { ChevronUp, ChevronDown } from "lucide-react";
import {
	useEffectEvent,
	useLayoutEffect,
	useRef,
	type PointerEvent,
} from "react";
import type { Story } from "@riffle/core/catalog";
import { changeCard } from "../navigation";
import { useActivity } from "../library/useActivity";
import { Recall } from "../recall/Recall";
import { useRecallSlot, type RecallSlot } from "./useRecallSlot";
import { Card } from "./Card";
import { resolveDrag } from "./gestures";

type FeedProps = {
	discovery: boolean;
	feed: readonly Story[];
	index: number;
	saved: readonly Story[];
	likes: readonly string[];
	onLike: (story: Story) => void;
	onSave: (story: Story) => void;
	state: "idle" | "loading" | "ready" | "error";
	retry: () => void;
};
export function Feed({
	discovery,
	feed: stories,
	index: anchorIndex,
	saved,
	likes,
	onLike,
	onSave,
	state,
	retry,
}: FeedProps) {
	const scroller = useRef<HTMLDivElement>(null);
	const current = useRef<HTMLDivElement>(null);
	const userScroll = useRef(false);
	const lastSlide = useRef<HTMLDivElement | null>(null);
	const start = useRef<{ x: number; y: number; pointer: number } | null>(null);
	const anchor = stories[anchorIndex];
	const review = useRecallSlot(discovery ? anchor : undefined);
	useActivity(
		discovery ? "discover" : "mode",
		review.active ? undefined : anchor,
	);
	const index = review.active ? anchorIndex + 1 : anchorIndex;
	const feed = review.slot
		? [
				...stories.slice(0, anchorIndex + 1),
				review.slot,
				...stories.slice(anchorIndex + 1),
			]
		: stories;
	const previous = feed[index - 1],
		next = feed[index + 1];

	function go(item: Story | RecallSlot | undefined) {
		if (!item) return;
		if ("recallStory" in item) {
			review.enter();
		} else {
			if (review.active) review.leave(item === next);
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
	const onScrollStep = useEffectEvent(go);
	useLayoutEffect(() => {
		const rail = scroller.current,
			slide = current.current;
		if (!rail || !slide) return;
		const old = lastSlide.current;
		lastSlide.current = slide;
		const direction =
			old === slide.previousElementSibling
				? 1
				: old === slide.nextElementSibling
					? -1
					: 0;
		// Native scrolling already animates the transition. Settle button and keyboard changes separately.
		if (
			old &&
			direction &&
			!userScroll.current &&
			!matchMedia("(prefers-reduced-motion: reduce)").matches
		) {
			slide.firstElementChild?.animate(
				[
					{ transform: "translateY(" + direction * 24 + "px)", opacity: 0.86 },
					{ transform: "translateY(0)", opacity: 1 },
				],
				{ duration: 185, easing: "cubic-bezier(.2,.75,.3,1)" },
			);
		}
		userScroll.current = false;
		rail.scrollTop = slide.offsetTop;
		start.current = null;
		function settle() {
			if (!rail || !slide) return;
			const offset = rail.scrollTop - slide.offsetTop;
			if (!userScroll.current) {
				if (offset < -1 || offset > slide.offsetHeight - rail.clientHeight + 1)
					rail.scrollTop = slide.offsetTop;
				return;
			}
			if (previous && offset < -rail.clientHeight / 2) onScrollStep(previous);
			else if (next && offset > slide.offsetHeight - rail.clientHeight / 2)
				onScrollStep(next);
			else userScroll.current = false;
		}
		let timer: number | undefined;
		function fallback() {
			window.clearTimeout(timer);
			timer = window.setTimeout(settle, 140);
		}
		const supportsEnd = "onscrollend" in rail;
		const event = supportsEnd ? "scrollend" : "scroll";
		const handler = supportsEnd ? settle : fallback;
		rail.addEventListener(event, handler);
		return () => {
			rail.removeEventListener(event, handler);
			window.clearTimeout(timer);
		};
	}, [previous, next, index]);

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
		if (event.pointerType === "mouse" && event.target.closest("h1,.setup"))
			return;
		// A drag from the gutter can otherwise select the entire card.
		if (event.pointerType === "mouse") event.preventDefault();
		start.current = {
			x: event.clientX,
			y: event.clientY,
			pointer: event.pointerId,
		};
		event.currentTarget.setPointerCapture(event.pointerId);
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
		if (direction === "expand")
			current.current
				?.querySelector<HTMLAnchorElement>('a.primary[href^="#/read/"]')
				?.click();
		else if (direction === "next") go(next);
		else if (direction === "previous") go(previous);
	}

	const endLabel = state === "ready" ? " · End" : " · Loading…";
	const first = Math.max(index - 1, 0);
	return (
		<>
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
				{feed.slice(first, index + 2).map((story, i) => {
					const active = first + i === index;
					return (
						<div
							className="slide"
							ref={active ? current : null}
							key={story.id}
							aria-hidden={!active}
							inert={!active}
							data-active={active}
						>
							{"recallStory" in story ? (
								<Recall story={story.recallStory} active={active} />
							) : (
								<Card
									story={story}
									active={active}
									liked={likes.includes(story.bookId)}
									saved={saved.includes(story)}
									onLike={() => onLike(story)}
									onSave={() => onSave(story)}
								/>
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
				<span className="position" aria-live="polite">
					{String(index + 1).padStart(2, "0")}
					{state === "ready" ? " / " + feed.length : ""}
					{!next && state !== "error" && endLabel}
				</span>
				{state === "error" ? (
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
