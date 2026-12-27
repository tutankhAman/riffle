import { useEffect, useEffectEvent, useState } from "react";
import {
	chapterTimeline,
	type ChapterTimeline,
} from "../narration/chapterTimeline";
import type { ReadingBook } from "./bookmark";
import { volumeWindow, type WindowData } from "./useBook";

export function useChapterTimeline(
	story: ReadingBook,
	data: WindowData | undefined,
	ordinal: number | undefined,
	translated = false,
) {
	const section =
		ordinal === undefined
			? undefined
			: data?.contents.filter((c) => c.ordinal <= ordinal).at(-1);
	const start = section?.ordinal;
	const title = section?.chapter;
	const end =
		start === undefined
			? undefined
			: (data?.contents.find((c) => c.ordinal > start)?.ordinal ?? data?.total);
	const visible = useEffectEvent(() => data?.blocks ?? []);
	const [timeline, setTimeline] = useState<ChapterTimeline>();
	useEffect(() => {
		if (start === undefined || end === undefined || title === undefined) return;
		const controller = new AbortController();
		const { signal } = controller;
		const blocks = new Map(
			visible()
				.filter((b) => b.ordinal >= start && b.ordinal < end)
				.map((b) => [b.ordinal, b.text]),
		);
		async function read(first: number, limit: number, name: string) {
			const texts: string[] = [];
			for (let i = first; i < limit; i++) {
				if ("owner" in story) {
					texts.push(story.blocks[i]!.text);
					continue;
				}
				if (!blocks.has(i)) {
					const page = await volumeWindow(story, i, signal);
					signal.throwIfAborted();
					if (!page?.blocks.length) throw Error();
					for (const b of page.blocks) blocks.set(b.ordinal, b.text);
				}
				texts.push(blocks.get(i)!);
			}
			setTimeline(
				chapterTimeline(name, first, texts, "owner" in story, translated),
			);
		}
		void read(start, end, title).catch(() => {
			if (!signal.aborted) setTimeline(undefined);
		});
		return () => controller.abort();
	}, [story, start, end, title, translated]);
	return timeline;
}
