import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutEffect, useRef, type PointerEvent } from "react";
import type { Story } from "@riffle/core/catalog";
import { changeCard } from "../navigation";
import { Card } from "./Card";
import { resolveDrag } from "./gestures";

type FeedProps = {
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
	feed,
	index,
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
	const start = useRef<{ x: number; y: number; pointer: number } | null>(null);
	const previous = feed[index - 1],
		next = feed[index + 1];

	useLayoutEffect(() => {
		const rail = scroller.current,
			slide = current.current;
		if (!rail || !slide) return;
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
			userScroll.current = false;
			if (offset < -rail.clientHeight / 2) changeCard(previous);
			else if (offset > slide.offsetHeight - rail.clientHeight / 2)
				changeCard(next);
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
		if (
			event.pointerType === "mouse" &&
			event.target.closest("h1,.label,.time")
		)
			return;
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
			current.current?.querySelector<HTMLAnchorElement>(".primary")?.click();
		else if (direction === "next") changeCard(next);
		else if (direction === "previous") changeCard(previous);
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
							<Card
								story={story}
								active={active}
								liked={likes.includes(story.bookId)}
								saved={saved.includes(story)}
								onLike={() => onLike(story)}
								onSave={() => onSave(story)}
							/>
						</div>
					);
				})}
			</div>
			<div className="pager flex justify-center items-center gap-5">
				<button
					className="circle"
					type="button"
					aria-label="Previous story"
					disabled={!previous}
					onClick={() => changeCard(previous)}
				>
					<ChevronLeft />
				</button>
				<span aria-live="polite">
					{index + 1}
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
					aria-label="Next story"
					disabled={!next}
					onClick={() => changeCard(next)}
				>
					<ChevronRight />
				</button>
			</div>
		</>
	);
}
