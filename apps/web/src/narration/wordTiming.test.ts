import { expect, test } from "bun:test";
import { wordIndex, wordTiming } from "./wordTiming";

test("word ranges preserve source offsets through quotes, repetition and curly apostrophes", () => {
	const text = "“I can’t,” said Alice. “I can’t!”";
	const words = wordTiming(text);
	expect(words.map((w) => text.slice(w.start, w.end))).toEqual([
		"I",
		"can’t",
		"said",
		"Alice",
		"I",
		"can’t",
	]);
	expect(words.at(-1)?.until).toBe(1);
	expect(wordTiming("… — ")).toEqual([]);
});
test("the media clock can seek forward and backward within a phrase", () => {
	const words = wordTiming("one two six ten");
	expect(wordIndex(words, 0, 4)).toBe(0);
	expect(wordIndex(words, 3.7, 4)).toBe(3);
	expect(wordIndex(words, 1, 4)).toBe(1);
	expect(wordIndex(words, 4, 4)).toBe(3);
	expect(wordIndex(words, 1, Infinity)).toBe(0);
});
