import { useEffect, useState } from "react";
import { createClient } from "@riffle/api-client";
import type { ReadingBook } from "./bookmark";

type Section = { ordinal: number; chapter: string; characters?: number };
export type WindowData = {
	contents: Section[];
	blocks: (Section & { text: string })[];
	next: number | null;
	total: number;
	before: number;
};
const client = createClient(location.origin);

export async function volumeWindow(
	story: Pick<ReadingBook, "id" | "editionId">,
	start: number,
	signal: AbortSignal,
) {
	const result = await client.editions({ id: story.editionId }).volume.get({
		query: { idea: story.id, start },
		fetch: {
			signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
		},
	});
	return result.data;
}

export function useBook(story: ReadingBook, start: number) {
	const [data, set] = useState<WindowData>();
	const [request, load] = useState({ start, append: false });
	const [failed, fail] = useState(false);
	useEffect(() => {
		const controller = new AbortController();
		fail(false);
		if (!request.append) set(undefined);
		async function fetchWindow() {
			if ("owner" in story) {
				const blocks = story.blocks
					.slice(request.start, request.start + 24)
					.map(({ chapter, text }, i) => ({
						chapter,
						text,
						ordinal: request.start + i,
					}));
				const total = story.blocks.length;
				const contents: Section[] = [];
				let before = 0;
				story.blocks.forEach(({ chapter, text }, ordinal) => {
					const length = Array.from(text).length;
					if (ordinal < request.start) before += length;
					const last = contents.at(-1);
					if (last?.chapter === chapter)
						last.characters = (last.characters ?? 0) + length;
					else contents.push({ ordinal, chapter, characters: length });
				});
				return {
					blocks,
					before,
					total,
					contents,
					next: request.start + 24 < total ? request.start + 24 : null,
				};
			}
			return volumeWindow(story, request.start, controller.signal);
		}
		fetchWindow()
			.then((page) => {
				if (!page?.blocks.length) throw Error();
				if (!controller.signal.aborted)
					set((old) =>
						old && request.append && old.next === request.start
							? {
									...page,
									before: old.before,
									blocks: [...old.blocks, ...page.blocks],
								}
							: page,
					);
			})
			.catch(() => {
				if (!controller.signal.aborted) fail(true);
			});
		return () => controller.abort();
	}, [request, story]);
	return { data, failed, load, retry: () => load({ ...request }) };
}
