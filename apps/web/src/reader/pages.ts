// Positions use source UTF-16 offsets, independent of font, viewport and narration markup.
export type Location = { ordinal: number; offset: number };
export function charRect(p: HTMLElement, index: number) {
	const nodes = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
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
export function visibleParagraphs(el: HTMLElement) {
	const box = el.getBoundingClientRect();
	return Array.from(el.querySelectorAll<HTMLElement>("[data-volume]")).filter(
		(p) =>
			Array.from(p.getClientRects()).some(
				(rect) =>
					rect.right > box.left + 1 &&
					rect.left < box.right - 1 &&
					rect.bottom > box.top + 4 &&
					rect.top < box.bottom - 4,
			),
	);
}
export function firstPosition(el: HTMLElement): Location | undefined {
	const p = visibleParagraphs(el)[0];
	if (!p) return;
	const box = el.getBoundingClientRect();
	let low = Number(p.dataset.trim ?? 0),
		high = low + (p.textContent?.length ?? 0);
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
) {
	const p = el.querySelector<HTMLElement>(
		'[data-volume="' + point.ordinal + '"]',
	);
	if (!p) return;
	const rect = charRect(p, point.offset);
	if (!rect) return;
	const box = el.getBoundingClientRect();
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
		const heading = p.previousElementSibling;
		el.scrollTop +=
			(point.offset === 0 && heading?.tagName === "H2"
				? heading.getBoundingClientRect().top
				: rect.top) -
			box.top -
			8;
	}
}
