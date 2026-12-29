// Positions use source UTF-16 offsets, independent of font, viewport and narration markup.
export type Location = { ordinal: number; offset: number };
export function charRect(p: HTMLElement, index: number, displayOffset = false) {
	const nodes = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
	// Translations preserve paragraph identity, but word boundaries can move.
	// Approximate within-paragraph positions in the original UTF-16 coordinates.
	const source = Number(p.dataset.sourceLength);
	if (source && !displayOffset)
		index = Math.floor((index * (p.textContent?.length ?? 0)) / source);
	let i = Math.max(0, index - Number(p.dataset.trim ?? 0));
	for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
		const length = node.textContent?.length ?? 0;
		if (i < length) {
			const range = document.createRange();
			range.setStart(node, i);
			range.setEnd(node, i + 1);
			return range.getBoundingClientRect();
		}
		i -= length;
	}
	return p.getClientRects()[0];
}
// Scroll mode draws under the phone controls. Keep jumps, narration and
// highlights in the unobstructed part of the article when they are shown.
export function readingBounds(el: HTMLElement, forTurn = false) {
	const box = el.getBoundingClientRect();
	if (
		el.dataset.mode === "page" ||
		(!forTurn && el.closest('[data-quiet="true"]'))
	)
		return box;
	const style = getComputedStyle(el);
	const top = box.top + (parseFloat(style.scrollPaddingTop) || 0);
	const bottom = box.bottom - (parseFloat(style.scrollPaddingBottom) || 0);
	return {
		top,
		bottom,
		left: box.left,
		right: box.right,
		height: bottom - top,
	};
}
export function visibleParagraphs(
	el: HTMLElement,
	firstOnly = false,
	includeHeadings = false,
) {
	const box = readingBounds(el);
	// Blocks follow reading order down the scroll view or across page columns.
	// A paragraph can span columns, so seek by its last edge, then check fragments.
	const paged = el.dataset.mode === "page";
	const children = el.children;
	let start = 0,
		end = children.length;
	while (start < end) {
		const mid = (start + end) >>> 1;
		const rect = children[mid]!.getBoundingClientRect();
		if (paged ? rect.right <= box.left + 1 : rect.bottom <= box.top + 4)
			start = mid + 1;
		else end = mid;
	}
	const visible: HTMLElement[] = [];
	for (let i = start; i < children.length; i++) {
		const node = children[i] as HTMLElement;
		const bounds = node.getBoundingClientRect();
		if (paged ? bounds.left >= box.right - 1 : bounds.top >= box.bottom - 4)
			break;
		if (
			node.dataset.volume === undefined &&
			!(includeHeadings && node.dataset.heading !== undefined)
		)
			continue;
		if (
			paged &&
			!Array.from(node.getClientRects()).some(
				(rect) =>
					rect.right > box.left + 1 &&
					rect.left < box.right - 1 &&
					rect.bottom > box.top + 4 &&
					rect.top < box.bottom - 4,
			)
		)
			continue;
		visible.push(node);
		if (firstOnly) break;
	}
	return visible;
}
export function firstPosition(el: HTMLElement): Location | undefined {
	const p = visibleParagraphs(el, true)[0];
	if (!p) return;
	const box = readingBounds(el);
	let low = Number(p.dataset.trim ?? 0),
		high = low + Number(p.dataset.sourceLength ?? p.textContent?.length ?? 0);
	while (low < high) {
		const mid = (low + high) >>> 1;
		const rect = charRect(p, mid);
		if (rect && (rect.right < box.left + 1 || rect.bottom < box.top + 4))
			low = mid + 1;
		else high = mid;
	}
	return { ordinal: Number(p.dataset.volume), offset: low };
}
export function turnWidth(el: HTMLElement) {
	return (
		el.getBoundingClientRect().width +
		parseFloat(getComputedStyle(el).columnGap)
	);
}
export function reveal(
	el: HTMLElement,
	point: Location,
	paged: boolean,
	onlyIfHidden = false,
	displayOffset = false,
) {
	const p = el.querySelector<HTMLElement>(
		'[data-volume="' + point.ordinal + '"]',
	);
	if (!p) return;
	const rect = charRect(p, point.offset, displayOffset);
	if (!rect) return;
	const box = readingBounds(el);
	if (
		onlyIfHidden &&
		rect.left >= box.left - 1 &&
		rect.right <= box.right + 1 &&
		rect.top >= box.top &&
		rect.bottom <= box.bottom
	)
		return;
	if (paged) {
		const step = turnWidth(el);
		el.scrollLeft =
			Math.floor((el.scrollLeft + rect.left - box.left + 1) / step) * step;
	} else {
		const heading = p.previousElementSibling?.matches(".pdf-figures")
			? p.previousElementSibling.previousElementSibling
			: p.previousElementSibling;
		el.scrollTop +=
			(point.offset === 0 && heading?.tagName === "H2"
				? heading.getBoundingClientRect().top
				: rect.top) -
			box.top -
			8;
	}
}

// Position a card in the flow of the original book. Measure the actual type
// after fonts, margins and line spacing have been applied.
export function frameExcerpt(el: HTMLElement, paged: boolean) {
	const mark = el.querySelector<HTMLElement>("mark.card-excerpt");
	if (!mark) return;
	el.querySelector("[data-lead]")?.removeAttribute("data-lead");
	// Measure unfragmented lines, then use a natural paragraph as the page break.
	const left = el.scrollLeft;
	el.style.columnCount = "auto";
	const first = mark.getClientRects()[0];
	if (first) {
		const { top, height } = readingBounds(el);
		const lines = Array.from(el.querySelectorAll("mark.card-excerpt")).flatMap(
			(m) => Array.from(m.getClientRects()),
		);
		const quoteHeight = (lines.at(-1)?.bottom ?? first.bottom) - first.top;
		const room = Math.max(
			height * 0.25,
			Math.min(height * 0.68, height - quoteHeight - 48),
		);
		const paragraph = mark.closest("p")!;
		let start: Element = paragraph;
		while (
			start.previousElementSibling?.tagName === "P" &&
			first.top - start.getBoundingClientRect().top < height * 0.33
		) {
			const prev = start.previousElementSibling;
			if (first.top - prev.getBoundingClientRect().top > room) break;
			start = prev;
		}
		const before = first.top - start.getBoundingClientRect().top;
		if (!paged) {
			// Leave enough space for the events leading up to the quote on small screens.
			const line = parseFloat(getComputedStyle(el).lineHeight);
			const context =
				before >= height * 0.25 && before <= room
					? before
					: Math.floor(room / line) * line;
			el.scrollTop += first.top - top - context - 5;
		} else if (
			before >= height * 0.2 &&
			before <= room &&
			start.previousElementSibling?.tagName === "P"
		) {
			start.setAttribute("data-lead", "");
		}
	}
	el.style.removeProperty("column-count");
	if (paged) el.scrollLeft = left;
}
