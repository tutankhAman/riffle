import {
	ArrowUp,
	ArrowLeft,
	ArrowRight,
	ArrowDown,
	Bookmark,
} from "lucide-react";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { Taste } from "@riffle/core/library";
import { useSession } from "../library/session";
import { back } from "../navigation";
import tabby from "../account/sleeping-tabby.webp";
import logo from "../riffle-icon.svg";
import "./walkthrough.css";

type Step = NonNullable<Taste["walkthrough"]>[number];
const steps: Step[] = ["browse", "open", "turn", "save"];
// The live demo can be replayed without changing saved guest progress.
export const accountPreview =
	typeof window !== "undefined" &&
	new URLSearchParams(location.search).get("preview") === "account-tour";
const demo =
	typeof window !== "undefined" &&
	new URLSearchParams(location.search).get("preview") === "tour";
const key = "riffle:walkthrough:v1";
const listeners = new Set<() => void>();
type GuestProgress = (Step | "invite")[];
let local: GuestProgress | undefined;
function store(progress: GuestProgress) {
	local = progress;
	try {
		if (!demo) localStorage.setItem(key, JSON.stringify(progress));
	} catch {
		/* Memory only. */
	}
	for (const notify of listeners) notify();
}
function read() {
	if (demo) return;
	try {
		const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
		local = Array.isArray(value)
			? [...steps, "invite" as const].filter((step) => value.includes(step))
			: undefined;
	} catch {
		/* Keep session progress when storage is unavailable. */
	}
}
function refresh(event: StorageEvent) {
	if (event.key && event.key !== key) return;
	read();
	for (const notify of listeners) notify();
}
function subscribe(notify: () => void) {
	listeners.add(notify);
	window.addEventListener("storage", refresh);
	return () => {
		listeners.delete(notify);
		if (!listeners.size) window.removeEventListener("storage", refresh);
	};
}
if (typeof window !== "undefined") read();

export function useWalkthrough(
	area: "discover" | "reader" | "passage",
	enabled: boolean,
) {
	const { owner } = useSession();
	const guest = useSyncExternalStore(subscribe, () => local);
	const progress = guest;
	const done = progress ?? [];
	// Keep a single itinerary across the feed and reader. When a step
	// needs the other screen, guide the reader there without advancing.
	const remaining = steps.filter((step) => !done.includes(step));
	function nextHint(): Step | "return" | "resume" | undefined {
		if (!enabled || owner !== "guest" || accountPreview || !remaining.length)
			return;
		if (area === "discover") {
			return remaining[0] === "turn" ? "resume" : remaining[0];
		}
		if (remaining.includes("turn")) return "turn";
		if (area === "passage" && remaining[0] === "save") return "return";
	}
	const current = nextHint();
	function advance(actions: Step[], skipped = false) {
		if (!current || (progress && actions.every((step) => done.includes(step))))
			return;
		const next = [...new Set([...done, ...actions])];
		if (!skipped && steps.every((step) => next.includes(step)))
			next.push("invite");
		store(next);
	}
	return {
		welcome: current === "browse" && !progress,
		start: () => advance([]),
		invite:
			!accountPreview &&
			enabled &&
			owner === "guest" &&
			guest?.includes("invite"),
		dismiss: () => store(steps),
		complete: (...actions: Step[]) => advance(actions),
		step: current,
		number: steps.length - remaining.length + 1,
		skip: () => advance(steps, true),
	};
}

export function TourWelcome({
	signedIn = false,
	start,
	skip,
}: {
	signedIn?: boolean;
	start: () => void;
	skip: () => void;
}) {
	return (
		<section
			className="tour-welcome"
			aria-label={signedIn ? "Your account" : "Welcome to Riffle"}
		>
			<div>
				<img src={logo} width="24" height="24" alt="" />
				Riffle
			</div>
			<img className="tour-cat" src={tabby} alt="" width="112" height="112" />
			{signedIn ? (
				<>
					<h2>
						Your reading
						<br />
						space.
					</h2>
					<p>
						Your bookmarks and reading progress sync across devices. Take a tour
						of your account.
					</p>
				</>
			) : (
				<>
					<h2>
						Welcome
						<br />
						to Riffle
					</h2>
					<p>
						Discover books one idea at a time. Open a card to read the passage
						behind it.
					</p>
				</>
			)}
			<footer>
				<button type="button" onClick={start}>
					{signedIn ? "Take the tour" : "Show me around"}{" "}
					<ArrowRight size={17} />
				</button>
				<button type="button" onClick={skip}>
					Skip tour
				</button>
			</footer>
		</section>
	);
}

type Hint = Step | "resume" | "return";
// Position relative to the moving slide, so native scrolling carries the
// tip with its target without scroll listeners or per-frame measurements.
function useTarget(step: Hint, mobile: boolean) {
	const ref = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		const el = ref.current;
		const root = el?.parentElement;
		if (!el || !root) return;
		const selector = {
			browse: '[data-step="next"]',
			open: ".continue .primary",
			resume: ".continue .primary",
			save: '[aria-label="Save idea"]',
			turn: '[aria-label="Next page"]',
			return: '[aria-label="Back"]',
		}[step];
		const target = (
			step === "browse" ? root.closest("main") : root
		)?.querySelector<HTMLElement>(selector);
		const art = root.querySelector<HTMLElement>(".art");
		if (!target) return;
		const place = () => {
			const bounds = root.getBoundingClientRect();
			const rect = target.getBoundingClientRect();
			const gesture =
				art &&
				((step === "browse" && (!rect.width || mobile)) ||
					(mobile && (step === "open" || step === "resume")));
			const box = gesture ? art.getBoundingClientRect() : rect;
			const x = box.left - bounds.left + box.width / 2;
			// Ignore the card's temporary translate during the slide-in animation.
			let y = box.top - bounds.top;
			if (root.contains(target) && !gesture) {
				let offset = 0;
				let node: HTMLElement | null = target;
				while (node && node !== root) {
					offset += node.offsetTop;
					node = node.offsetParent as HTMLElement | null;
				}
				if (node === root) y = offset;
			}
			const w = el.offsetWidth,
				h = el.offsetHeight;
			let side = gesture ? "gesture" : step === "return" ? "below" : "above";
			if (
				!gesture &&
				(step === "browse" || step === "turn" || (step === "save" && !mobile))
			)
				side = "left";
			const clamp = (value: number, max: number) =>
				Math.max(8, Math.min(value, max - 8));
			const left = clamp(
				side === "left" ? x - box.width / 2 - w - 13 : x - w / 2,
				bounds.width - w,
			);
			const top = gesture
				? y + Math.min(box.height * 0.23, 180)
				: side === "left"
					? y + (box.height - h) / 2
					: side === "below"
						? y + box.height + 12
						: y - h - 12;
			el.dataset.side = side;
			el.style.left = `${left}px`;
			el.style.top = `${clamp(top, bounds.height - h)}px`;
			el.style.setProperty(
				"--tip",
				`${Math.max(18, Math.min(w - 18, x - left))}px`,
			);
			target.classList.toggle("tour-target", !gesture);
		};
		place();
		const observer = new ResizeObserver(place);
		for (const item of [root, el, target, target.parentElement, art])
			if (item) observer.observe(item);
		window.addEventListener("resize", place);
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", place);
			target.classList.remove("tour-target");
		};
	}, [step, mobile]);
	return ref;
}
export function Walkthrough({
	step,
	number,
	mobile,
	paged,
	skip,
}: {
	step: Hint;
	number: number;
	mobile: boolean;
	paged?: boolean;
	skip: () => void;
}) {
	const ref = useTarget(step, mobile);
	const [Icon, copy] = (
		{
			browse: mobile
				? [ArrowUp, "Swipe up to find a new idea"]
				: [ArrowDown, "Scroll or click for more"],
			open: mobile
				? [ArrowLeft, "Swipe left to open the book"]
				: [ArrowRight, "Open the book here"],
			resume: [
				mobile ? ArrowLeft : ArrowRight,
				mobile
					? "Swipe left to keep reading"
					: "Click the card to keep reading",
			],
			return: [ArrowLeft, "Back to feed to bookmark"],
			save: [Bookmark, "Bookmark this idea"],
			turn: paged
				? mobile
					? [ArrowLeft, "Swipe left to turn"]
					: [ArrowRight, "Use ← or → to turn a page"]
				: mobile
					? [ArrowUp, "Swipe up to read"]
					: [ArrowDown, "Scroll or turn the page"],
		} satisfies Record<typeof step, [typeof ArrowDown, string]>
	)[step];
	return (
		<div ref={ref} className="walkthrough" data-hint={step}>
			<Icon size={17} aria-hidden="true" />
			<span role="status">
				<strong>
					Step {number} of {steps.length}
				</strong>
				{step === "return" ? (
					<button className="hint-back" type="button" onClick={back}>
						{copy}
					</button>
				) : (
					copy
				)}
			</span>
			<button type="button" aria-label="Skip tour" onClick={skip}>
				Skip
			</button>
		</div>
	);
}
