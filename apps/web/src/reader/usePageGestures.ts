import { useSelectionGuard } from "../useSelectionGuard";
import { useRef, type MouseEvent, type PointerEvent } from "react";

// The first tour step and the reader share exactly the same tap zones.
export function pageDirection(reader: Element, clientX: number) {
	const bounds = reader.getBoundingClientRect();
	const x = (clientX - bounds.left) / bounds.width;
	return x < 1 / 3 ? -1 : x > 2 / 3 ? 1 : 0;
}

// The page includes the margins, even when the text column is narrow.
// Keep player controls, dialogs and buttons out of the gesture surface.
function onPage(event: MouseEvent<HTMLDivElement>, quiet: boolean) {
	const target = event.target;
	return (
		target instanceof Element &&
		!target.closest("button,dialog") &&
		(target.matches(".volume-paper") ||
			!!target.closest(".volume-text") ||
			(quiet &&
				(target === event.currentTarget || target.matches(".volume-bar"))))
	);
}

export function usePageGestures(
	paged: boolean,
	quiet: boolean,
	turn: (direction: -1 | 1) => void,
	toggle: () => void,
) {
	const start = useRef<{ x: number; y: number; id: number } | null>(null);

	useSelectionGuard(start);
	return {
		onMouseDown(e: MouseEvent<HTMLDivElement>) {
			// Browsers can snap a double click in blank space to the nearest word.
			// Keep page clicks, but only start native selection on a line of text.
			if (e.button !== 0 || !onPage(e, quiet) || !(e.target instanceof Element))
				return;
			const line = e.target.closest(".volume-text p, .volume-text h2");
			if (line) {
				const range = document.createRange();
				range.selectNodeContents(line);
				if (
					Array.from(range.getClientRects()).some(
						(rect) =>
							e.clientX >= rect.left &&
							e.clientX <= rect.right &&
							e.clientY >= rect.top &&
							e.clientY <= rect.bottom,
					)
				)
					return;
			}
			e.preventDefault();
		},
		onPointerDown(e: PointerEvent<HTMLDivElement>) {
			start.current =
				e.isPrimary &&
				!document.querySelector("dialog[open]") &&
				e.button === 0 &&
				onPage(e, quiet) &&
				window.getSelection()?.isCollapsed !== false
					? { x: e.clientX, y: e.clientY, id: e.pointerId }
					: null;
		},
		onPointerCancel() {
			start.current = null;
		},
		onPointerUp(e: PointerEvent<HTMLDivElement>) {
			const from = start.current;
			if (!from || from.id !== e.pointerId) return;
			const dx = e.clientX - from.x;
			const dy = e.clientY - from.y;
			if (Math.hypot(dx, dy) <= 10) return;
			// A swipe or selection drag can still produce a compatibility click.
			start.current = null;
			if (
				paged &&
				e.pointerType === "touch" &&
				Math.abs(dx) > 50 &&
				Math.abs(dx) > Math.abs(dy) &&
				window.getSelection()?.isCollapsed !== false
			)
				turn(dx < 0 ? 1 : -1);
		},
		onClick(e: MouseEvent<HTMLDivElement>) {
			const from = start.current;
			start.current = null;
			if (
				!from ||
				e.defaultPrevented ||
				e.ctrlKey ||
				e.metaKey ||
				e.shiftKey ||
				e.altKey ||
				!onPage(e, quiet) ||
				window.getSelection()?.isCollapsed === false
			)
				return;
			const direction = pageDirection(e.currentTarget, from.x);
			if (direction) turn(direction);
			else toggle();
		},
	};
}
