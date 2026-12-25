import type { Story } from "@riffle/core/catalog";
import { useEffect, useRef } from "react";
import { activity, currentData } from "./session";

export function usePreview(story: Story | undefined, text: string) {
	const heading = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		const node = heading.current;
		if (
			!node ||
			!story ||
			currentData().history[story.bookId]?.previews?.[story.id] !== undefined
		)
			return;
		if (!text) return;
		const delay = Math.max(2500, Array.from(text).length * 50);
		let visible = false,
			finished = false;
		let timer: number | undefined;
		function foreground() {
			return visible && !document.hidden && document.hasFocus();
		}
		const schedule = () => {
			window.clearTimeout(timer);
			if (!foreground() || finished) return;
			timer = window.setTimeout(() => {
				if (!foreground() || !node.isConnected || finished) return;
				finished = true;
				activity(story, { kind: "complete" });
			}, delay);
		};
		const observer = new IntersectionObserver(
			(entries) => {
				visible = (entries.at(-1)?.intersectionRatio ?? 0) >= 0.9;
				schedule();
			},
			{ threshold: 0.9 },
		);
		observer.observe(node);
		document.addEventListener("visibilitychange", schedule);
		window.addEventListener("focus", schedule);
		window.addEventListener("blur", schedule);
		return () => {
			observer.disconnect();
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", schedule);
			window.removeEventListener("focus", schedule);
			window.removeEventListener("blur", schedule);
		};
	}, [story, text]);
	return heading;
}
