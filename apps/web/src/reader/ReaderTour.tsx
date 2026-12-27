import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronLeft } from "lucide-react";
import "./reader-tour.css";

export function ReaderTour({
	phone,
	paged,
	close,
}: {
	phone: boolean;
	paged: boolean;
	close: () => void;
}) {
	const [index, set] = useState(0);
	const card = useRef<HTMLElement>(null);
	const all = useMemo(
		() =>
			[
				[
					'[aria-label="Next page"]',
					"Turn the page",
					paged
						? phone
							? "Swipe left to advance, right to go back. Tap the middle to toggle controls."
							: "Use the arrow keys or click either edge to turn pages. Click the middle to hide or show controls."
						: "Scroll or use the arrows. Tap the middle to toggle controls.",
				],
				[
					".volume-contents",
					"Find a chapter",
					"Open the chapter list to jump ahead or revisit an earlier section.",
				],
				[
					".aa-trigger",
					"Make it yours",
					"Use Aa for text size, theme, reading mode and language.",
				],
				[
					'[aria-label="Passage tools"]',
					"Keep a passage",
					phone
						? "Press and hold to select text. Translate it or save a note with the quote."
						: "Drag to select text. Translate it or save a note with the quote.",
				],
				[
					".audio-trigger",
					"Listen along",
					"Start listening here. Pause or change the speed in the player.",
				],
				[
					".pico-trigger",
					"Meet Pico",
					"Type or talk to Pico about a character or a selected passage.",
				],
			] as const,
		[phone, paged],
	);
	const [available, show] = useState<string[]>();
	const steps = all.filter(([s]) => !available || available.includes(s));
	const [selector, title, copy] = steps[index]!;

	const last = index === steps.length - 1;
	useLayoutEffect(() => {
		const el = card.current!;
		const root = el.closest(".volume")!;
		if (!available) {
			show(
				all
					.map(([s]) => s)
					.filter((s) => root.querySelector(s)?.getClientRects().length),
			);
			return;
		}
		const target = root.querySelector<HTMLElement>(selector);
		if (!target?.getClientRects().length) {
			if (last) close();
			else set(index + 1);
			return;
		}
		function position() {
			const box = target!.getBoundingClientRect();
			const center = box.left + box.width / 2;
			const above = box.top > innerHeight / 2;
			// Keep the audio player and Pico usable while pointing at the footer.
			const top = target!.closest(".volume-footer")
				? Math.min(
						box.top,
						root.querySelector(".pico-trigger")?.getBoundingClientRect().top ??
							box.top,
						root.querySelector(".audio-dock")?.getBoundingClientRect().top ??
							box.top,
					)
				: box.top;
			el.toggleAttribute("data-lifted", top < box.top);
			const left = Math.max(
				12,
				Math.min(innerWidth - el.offsetWidth - 12, center - el.offsetWidth / 2),
			);
			el.style.left = left + "px";
			el.style.top =
				Math.max(
					6,
					Math.min(
						innerHeight - el.offsetHeight - 6,
						above ? top - el.offsetHeight - 12 : box.bottom + 12,
					),
				) + "px";
			el.style.setProperty(
				"--tip",
				Math.max(20, Math.min(el.offsetWidth - 20, center - left)) + "px",
			);
			el.dataset.above = String(above);
		}
		target.classList.add("tour-focus");
		position();
		const observer = new ResizeObserver(position);
		observer.observe(el);
		observer.observe(target);
		observer.observe(root);
		window.addEventListener("resize", position);
		function outside(e: Event) {
			if (!el.contains(e.target as Node)) close();
		}
		function key(e: KeyboardEvent) {
			if (e.key === "Escape") {
				e.preventDefault();
				e.stopPropagation();
				close();
			} else if (
				["ArrowRight", "ArrowLeft", "PageDown", "PageUp"].includes(e.key)
			)
				close();
		}
		document.addEventListener("pointerdown", outside, true);
		document.addEventListener("wheel", outside, true);
		document.addEventListener("keydown", key, true);
		return () => {
			target.classList.remove("tour-focus");
			observer.disconnect();
			window.removeEventListener("resize", position);
			document.removeEventListener("pointerdown", outside, true);
			document.removeEventListener("wheel", outside, true);
			document.removeEventListener("keydown", key, true);
		};
	}, [selector, index, last, close, available, all]);
	return (
		<aside className="reader-tour" ref={card} aria-label="Reader tour">
			<div aria-live="polite" aria-atomic="true">
				<header>
					<strong>{title}</strong>
					<span>
						{index + 1} / {steps.length}
					</span>
				</header>
				<p>{copy}</p>
			</div>
			<footer>
				<button type="button" onClick={close}>
					Skip tour
				</button>
				{index > 0 && (
					<button
						type="button"
						aria-label="Previous tip"
						onClick={() => {
							let prev = index - 1;
							while (
								prev > 0 &&
								!document.querySelector(steps[prev]![0])?.getClientRects()
									.length
							)
								prev--;
							set(prev);
						}}
					>
						<ChevronLeft size={16} />
					</button>
				)}
				<button type="button" onClick={() => (last ? close() : set(index + 1))}>
					{last ? "Start reading" : "Next"}
					{!last && <ArrowRight size={14} />}
				</button>
			</footer>
		</aside>
	);
}
