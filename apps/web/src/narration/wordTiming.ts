// The on-demand speech response has no word timestamps. Weight words by
// approximate speaking effort and leave extra time at phrase boundaries.
const tokenizer = new Intl.Segmenter("en", { granularity: "word" });
export function wordTiming(text: string) {
	const parts = Array.from(tokenizer.segment(text)).filter(
		(part) => part.isWordLike,
	);
	let total = 0;
	const words = parts.map(({ index, segment }, i) => {
		const end = index + segment.length;
		const gap = text.slice(end, parts[i + 1]?.index);
		const pause = /[.!?…。！？।॥]/u.test(gap)
			? 1.1
			: /[,;:—]/u.test(gap)
				? 0.52
				: 0;
		total += 0.55 + Math.min(segment.length, 14) * 0.13 + pause;
		return { start: index, end, until: total };
	});
	return words.map((word) => ({ ...word, until: word.until / total }));
}
export type Word = ReturnType<typeof wordTiming>[number];

export function wordIndex(words: Word[], time: number, duration: number) {
	if (!Number.isFinite(duration) || duration <= 0) return 0;
	const fraction = time / duration;
	const i = words.findIndex((word) => word.until > fraction);
	return i < 0 ? Math.max(0, words.length - 1) : i;
}
