import { useRef, useLayoutEffect } from "react";

const easeOut = "cubic-bezier(0.23, 1, 0.32, 1)";
const drawer = "cubic-bezier(0.32, 0.72, 0, 1)";

function frame(panel: HTMLDialogElement) {
	const { transform, opacity } = getComputedStyle(panel);
	return { transform, opacity };
}

// Keep only the outgoing visual frame across sessions. Mic, requests and
// modal focus are released on dismissal, even during an interrupted entrance.
export function usePanelMotion() {
	const leaving = useRef<HTMLDialogElement | null>(null);
	const from = useRef<Keyframe | null>(null);
	function prepare() {
		const previous = leaving.current;
		from.current = previous ? frame(previous) : null;
		leaving.current = null;
	}
	function move(panel: HTMLDialogElement, closing: boolean) {
		const phone = matchMedia("(max-width: 700px)").matches;
		const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
		const hidden = {
			opacity: 0,
			transform: reduced
				? "none"
				: phone
					? "translateY(100%)"
					: "translateY(8px) scale(.955)",
		};
		const start = closing ? frame(panel) : (from.current ?? hidden);
		from.current = null;
		panel.getAnimations().forEach((animation) => animation.cancel());
		if (closing) {
			leaving.current = panel;
			panel.inert = true;
			panel.dataset.leaving = "";
			panel.close();
		}
		return panel.animate(
			[start, closing ? hidden : { opacity: 1, transform: "none" }],
			{
				fill: closing ? "forwards" : "none",
				easing: phone ? drawer : easeOut,
				duration: reduced
					? 100
					: phone
						? closing
							? 240
							: 340
						: closing
							? 160
							: 220,
			},
		);
	}
	function exit(panel: HTMLDialogElement, remove: () => void) {
		const animation = move(panel, true);
		animation.onfinish = () => {
			if (leaving.current !== panel) return;
			leaving.current = null;
			remove();
		};
	}
	return {
		prepare,
		enter: (panel: HTMLDialogElement) => move(panel, false),
		exit,
	};
}

// The dock is right-aligned. Resize the glass separately so the artwork and
// letters never stretch when a longer invitation replaces the resting label.
export function usePillMotion() {
	const surface = useRef<HTMLSpanElement>(null);
	const width = useRef(0);
	useLayoutEffect(() => {
		const glass = surface.current;
		const portrait =
			glass?.parentElement?.querySelector<HTMLElement>(".pico-mark");
		if (!glass || !portrait) return;
		const next = glass.offsetWidth;
		const last = width.current;
		width.current = next;
		if (
			!next ||
			!last ||
			last === next ||
			matchMedia("(prefers-reduced-motion: reduce)").matches
		)
			return;
		const previous =
			last * new DOMMatrixReadOnly(getComputedStyle(glass).transform).a;
		for (const element of [glass, portrait])
			element
				.getAnimations()
				.filter((a) => a.id === "pico-resize")
				.forEach((a) => a.cancel());
		const timing = { duration: 220, easing: easeOut, id: "pico-resize" };
		glass.animate(
			[{ transform: "scaleX(" + previous / next + ")" }, { transform: "none" }],
			timing,
		);
		portrait.animate(
			[{ translate: next - previous + "px" }, { translate: "0px" }],
			timing,
		);
	});
	return surface;
}
