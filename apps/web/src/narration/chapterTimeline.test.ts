import { expect, test } from "bun:test";
import { chapterTimeline } from "./chapterTimeline";

test("chapter time continues across successive audio clips and resets at the next chapter", () => {
	const first = chapterTimeline("I", 4, [
		"One two three four five.",
		"* * *",
		"Six seven eight nine ten.",
	]);
	expect(first.locate(4, 0, 7, 7)).toEqual(first.locate(6, 0, 0, 3));
	expect(first.target(2)).toEqual({ block: 6, segment: 0, fraction: 0 });
	expect(first.locate(6, 0, 1.5, 3)).toEqual({ elapsed: 3, duration: 4 });
	expect(first.target(4)).toEqual({ block: 6, segment: 0, fraction: 1 });
	expect(first.locate(7, 0, 0, 10)).toBeUndefined();
	const second = chapterTimeline("II", 7, ["A fresh start."]);
	expect(second.locate(7, 0, 0, 10)?.elapsed).toBe(0);
});

test("a seek into a long paragraph resolves to the speech segment and clip fraction", () => {
	const timeline = chapterTimeline("I", 12, [
		"A long sentence that includes several words to narrate. ".repeat(20),
	]);
	const position = timeline.locate(12, 1, 2, 8)!;
	const target = timeline.target(position.elapsed);
	expect(target.segment).toBe(1);
	expect(target.block).toBe(12);
	expect(target.fraction).toBeCloseTo(0.25);
});
