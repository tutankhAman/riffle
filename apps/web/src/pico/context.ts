import { charRect, visibleParagraphs } from "../reader/pages";
import type { WindowData } from "../reader/useBook";

export type Focus = {
	block: number;
	chapter: string;
	end: number;
	selection: string;
};
export function readingFocus(
	article: HTMLElement,
	data: WindowData,
): Focus | undefined {
	const selection = window.getSelection();
	const range =
		selection && !selection.isCollapsed && selection.rangeCount
			? selection.getRangeAt(0)
			: undefined;
	const start = range?.startContainer;
	const paragraph = (
		start instanceof Element ? start : start?.parentElement
	)?.closest<HTMLElement>("p[data-volume]");
	const selected =
		paragraph &&
		article.contains(paragraph) &&
		range &&
		paragraph.contains(range.endContainer)
			? range
			: undefined;
	const p = selected ? paragraph : visibleParagraphs(article)[0];
	if (!p) return;
	const block = Number(p.dataset.volume);
	const source = data.blocks.find((b) => b.ordinal === block);
	if (!source) return;
	const bounds = article.getBoundingClientRect();
	const trim = Number(p.dataset.trim ?? 0);
	let end = source.text.length;
	if (selected && !p.dataset.sourceLength) {
		const prefix = document.createRange();
		prefix.selectNodeContents(p);
		prefix.setEnd(selected.endContainer, selected.endOffset);
		end = trim + prefix.toString().length;
	} else if (!selected) {
		// Only send the visible prefix of a long paragraph, even across page columns.
		let low = trim;
		while (low < end) {
			const mid = (low + end) >>> 1;
			const box = charRect(p, mid);
			if (box && (box.left >= bounds.right || box.bottom > bounds.bottom + 1))
				end = mid;
			else low = mid + 1;
		}
	}
	if (!end || end <= trim) return;
	return {
		block,
		end,
		chapter: source.chapter,
		selection: selected?.toString().trim().slice(0, 1400) ?? "",
	};
}

export type Reference = { ordinal: number; chapter: string };
export type Reply = { answer: string; sources: Reference[] };
export async function readReply(
	response: Response,
	update: (text: string) => void,
): Promise<Reply> {
	if (!response.ok || !response.body) throw Error();
	const stream = response.body.pipeThrough(new TextDecoderStream()).getReader();
	let pending = "";
	try {
		while (true) {
			const { done, value } = await stream.read();
			if (done) throw Error();
			pending += value;
			const lines = pending.split("\n");
			pending = lines.pop()!;
			for (const line of lines) {
				if (!line.trim()) continue;
				const event = JSON.parse(line);
				if (event.error) throw Error();
				if (typeof event.partial === "string") update(event.partial);
				if (typeof event.answer === "string" && Array.isArray(event.sources))
					return event;
			}
		}
	} finally {
		await stream.cancel().catch(() => {});
	}
}
