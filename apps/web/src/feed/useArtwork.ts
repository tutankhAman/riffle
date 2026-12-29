import { useEffect } from "react";
import { conserve } from "./buffer";
import { illustration } from "./illustrations";

// The rail mounts the adjacent cards itself. Warm just the two beyond
// that window, after the current card has had time to paint.
export function useArtwork(second?: string, third?: string) {
	useEffect(() => {
		if (!second || conserve()) return;
		const pending: HTMLImageElement[] = [];
		let timer: number;
		function stop() {
			clearTimeout(timer);
			for (const image of pending.splice(0)) {
				image.removeAttribute("srcset");
				image.removeAttribute("src");
			}
		}
		function schedule() {
			stop();
			if (document.hidden) return;
			timer = window.setTimeout(() => {
				for (const book of [second, third]) {
					const url = book && illustration(book);
					if (!url) continue;
					const image = new Image();
					image.fetchPriority = "low";
					image.decoding = "async";
					image.src = url;
					pending.push(image);
					void image.decode().catch(() => {});
				}
			}, 650);
		}
		schedule();
		document.addEventListener("visibilitychange", schedule);
		return () => {
			stop();
			document.removeEventListener("visibilitychange", schedule);
		};
	}, [second, third]);
}
