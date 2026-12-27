import { speechSegments, readingSegments } from "@riffle/core/speechSegments";

// Narration is synthesized on demand. Keep a stable chapter scale at
// ~150 words/minute and interpolate within each clip using its media clock.
export function chapterTimeline(
	title: string,
	start: number,
	texts: string[],
	privateBook = false,
	translated = false,
) {
	let duration = 0;
	const clips = texts.flatMap((text, index) => {
		if (!privateBook && !/[\p{L}\p{N}]/u.test(text)) return [];
		return (translated ? readingSegments(text) : speechSegments(text)).map(
			(part, segment) => {
				const length = part.split(/\s+/u).length / 2.5;
				const clip = { block: start + index, segment, start: duration, length };
				duration += length;
				return clip;
			},
		);
	});
	if (!clips.length) throw new Error("No spoken text");
	const byBlock = new Map<number, number>();
	clips.forEach((clip, i) => {
		if (clip.segment === 0) byBlock.set(clip.block, i);
	});
	return {
		title,
		locate(block: number, segment: number, elapsed: number, seconds: number) {
			const first = byBlock.get(block);
			if (first === undefined) return;
			const clip = clips[first + segment];
			if (!clip || clip.block !== block) return;
			const fraction = seconds > 0 ? Math.min(1, elapsed / seconds) : 0;
			return { elapsed: clip.start + clip.length * fraction, duration };
		},
		target(time: number) {
			const clip =
				clips.find((c) => time < c.start + c.length) ??
				clips[clips.length - 1]!;
			return {
				block: clip.block,
				segment: clip.segment,
				fraction: Math.max(0, Math.min(1, (time - clip.start) / clip.length)),
			};
		},
	};
}
export type ChapterTimeline = ReturnType<typeof chapterTimeline>;
