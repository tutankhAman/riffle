import { useEffect } from "react";
import type { Story } from "@riffle/core/catalog";
import { activity } from "./session";
import { bookOrder } from "@riffle/core/catalog";

export function useActivity(page: string, story: Story | undefined) {
	useEffect(() => {
		if (!story) return;
		const card = page === "discover" || page === "mode";
		let visited = false;
		const entered = performance.now();
		function encounter() {
			if (!story || visited || document.hidden) return;
			visited = true;
			activity(story, { kind: "visit" });
		}
		encounter();
		document.addEventListener("visibilitychange", encounter);
		return () => {
			document.removeEventListener("visibilitychange", encounter);
			if (
				card &&
				performance.now() - entered < 2000 &&
				visited &&
				location.pathname.startsWith("/" + page + "/") &&
				!location.pathname.endsWith("/" + story.id)
			)
				activity(story, { kind: "skip" });
		};
	}, [page, story]);

	useEffect(() => {
		if (!story || (page !== "read" && page !== "source")) return;
		const chapters = bookOrder(story);
		const elements = document.querySelectorAll<HTMLElement>(
			"main [data-paragraph]",
		);
		const visible = new Set<HTMLElement>();
		const dwell = new Map<Element, number>();
		const observer = new IntersectionObserver((entries) => {
			for (const entry of entries) {
				if (!(entry.target instanceof HTMLElement)) continue;
				if (entry.isIntersecting) visible.add(entry.target);
				else visible.delete(entry.target);
			}
		});
		for (const node of elements) observer.observe(node);
		let last = performance.now();
		let interaction = last;
		function active() {
			interaction = performance.now();
		}
		const signals = ["scroll", "keydown", "pointerdown", "focus"];
		for (const signal of signals)
			window.addEventListener(signal, active, { passive: true });
		function reset() {
			last = performance.now();
		}
		document.addEventListener("visibilitychange", reset);
		const timer = window.setInterval(() => {
			const now = performance.now(),
				ms = Math.min(1000, Math.round(now - last));
			last = now;
			if (
				now - interaction > 60000 ||
				document.hidden ||
				!document.hasFocus() ||
				!visible.size ||
				ms <= 0
			)
				return;
			const groups = new Map<Story, number[]>();

			for (const node of visible) {
				// A classic may have a single paragraph taller than the viewport.
				// Measure only intersecting blocks and keep the full reading time requirement.
				const { top, bottom, height } = node.getBoundingClientRect();
				const shown = Math.min(innerHeight, bottom) - Math.max(0, top);
				if (height <= 0 || shown < 0.55 * Math.min(height, innerHeight))
					continue;
				const chapter = chapters.find(
					(item) => item.id === node.dataset.chapter,
				);
				if (!chapter) continue;
				const index = Number(node.dataset.paragraph) - 1;
				const text = chapter.passage.en[index];
				if (!text) continue;

				const duration = (dwell.get(node) ?? 0) + ms;
				dwell.set(node, duration);
				const blocks = groups.get(chapter) ?? [];
				if (duration >= Math.max(1400, Array.from(text).length * 30))
					blocks.push(index);
				groups.set(chapter, blocks);
			}
			for (const [chapter, blocks] of groups)
				activity(chapter, {
					kind: "exposure",
					blocks,
					ms: ms / groups.size,
					context: page === "read",
				});
		}, 750);
		return () => {
			observer.disconnect();
			for (const signal of signals) window.removeEventListener(signal, active);
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", reset);
		};
	}, [page, story]);
}
