import { useEffect, useEffectEvent, useRef } from "react";
import {
	privatePosition,
	getBookmark,
	storePrivate,
	type ReadingBook,
} from "./bookmark";
import { activity } from "../library/session";
import { visibleParagraphs, type Location } from "./pages";
import type { WindowData } from "./useBook";

export function useReading(
	story: ReadingBook,
	data: WindowData | undefined,
	point: React.RefObject<Location>,
	text: React.RefObject<HTMLElement | null>,
	card: number | undefined,
) {
	const engaged = useRef(false);
	// A card is a preview until the reader advances or starts playback.
	const preview = useRef(
		card !== undefined &&
			("owner" in story ? !!privatePosition(story) : !!getBookmark(story)),
	);
	const dwell = useRef(new Map<number, number>());
	const emit = (ms: number, read: [number, number][]) => {
		if (preview.current && !read.length) return;
		const { ordinal, offset } =
			(preview.current && !("owner" in story) && getBookmark(story)) ||
			point.current;
		if ("owner" in story && preview.current) return;
		if ("owner" in story)
			return storePrivate(story.owner, story.id, point.current);
		activity(story, {
			kind: "exposure",
			context: read.some(([id]) => id === card),
			ms,
			blocks: [],
			volume: { position: ordinal, offset, read },
		});
	};
	const save = useEffectEvent(emit);
	const measure = useEffectEvent((ms: number) => {
		if (!data || !text.current) return;
		const read: [number, number][] = [];
		const box = text.current.getBoundingClientRect();
		for (const node of visibleParagraphs(text.current)) {
			const id = Number(node.dataset.volume);
			if (
				!Array.from(node.getClientRects()).some(
					(r) =>
						r.left < box.right &&
						r.right > box.left &&
						Math.min(box.bottom, r.bottom) - Math.max(box.top, r.top) >=
							0.55 * Math.min(r.height, box.height),
				)
			)
				continue;
			const length = Array.from(
				data.blocks.find((b) => b.ordinal === id)?.text ?? "",
			).length;
			const before = dwell.current.get(id) ?? 0,
				needed = Math.max(1400, length * 30);
			dwell.current.set(id, before + ms);
			if (read.length < 24 && before < needed && before + ms >= needed)
				read.push([id, length]);
		}
		if (engaged.current || read.length) {
			engaged.current = true;
			save(ms, read);
		}
	});
	const ready = !!data;
	useEffect(() => {
		if (!ready) return;
		let last = performance.now(),
			input = last,
			total = 0;
		const active = () => {
			input = performance.now();
		};
		const events = ["pointerdown", "keydown", "wheel", "touchstart", "focus"];
		for (const name of events)
			window.addEventListener(name, active, { passive: true });
		const flush = () => {
			if (engaged.current) save(1, []);
		};
		const tick = setInterval(() => {
			const now = performance.now(),
				ms = Math.min(1000, Math.round(now - last));
			last = now;
			if (
				ms <= 0 ||
				document.hidden ||
				!document.hasFocus() ||
				now - input > 60000 ||
				document.querySelector("dialog[open]")
			)
				return;
			total += ms;
			if (total >= 2100) engaged.current = true;
			measure(ms);
		}, 750);
		window.addEventListener("pagehide", flush);
		return () => {
			clearInterval(tick);
			for (const name of events) window.removeEventListener(name, active);
			window.removeEventListener("pagehide", flush);
			flush();
		};
	}, [ready]);
	return {
		moved(savePosition = false) {
			preview.current = false;
			engaged.current = true;
			if (savePosition) emit(1, []);
		},
		heard(block: number, ms: number) {
			preview.current = false;
			const row = data?.blocks.find((b) => b.ordinal === block);
			if (row)
				emit(Math.min(1000, Math.max(1, ms)), [
					[block, Array.from(row.text).length],
				]);
		},
	};
}
