import { expect, test } from "bun:test";
import { parsePosition } from "./bookAudio";

const headers = () => new Headers({ "X-Block": "0", "X-Segment": "3" });
test("book audio admits final clips and strictly advancing segment boundaries", () => {
	const h = headers();
	expect(parsePosition(h)).toEqual({
		position: { block: 0, segment: 3 },
		next: null,
	});
	h.set("X-Next-Block", "0");
	h.set("X-Next-Segment", "4");
	expect(parsePosition(h).next).toEqual({ block: 0, segment: 4 });
	h.set("X-Next-Block", "1");
	h.set("X-Next-Segment", "0");
	expect(parsePosition(h).next).toEqual({ block: 1, segment: 0 });
});
test("a stale, partial, or repeating cursor cannot grow the audio queue", () => {
	const h = headers();
	expect(() => parsePosition(h, { block: 1, segment: 0 })).toThrow();
	h.set("X-Next-Block", "0");
	expect(() => parsePosition(h)).toThrow();
	h.set("X-Next-Segment", "3");
	expect(() => parsePosition(h)).toThrow();
	h.set("X-Next-Segment", "5");
	expect(() => parsePosition(h)).toThrow();
	h.set("X-Next-Segment", "-1");
	expect(() => parsePosition(h)).toThrow();
});

import { segmentAt } from "@riffle/core/speechSegments";
test("reading positions select the same segment boundaries as book speech", () => {
	const sentence =
		"🌻 The clock struck twelve, and suddenly all the birds in the trees fell silent.";
	const text = "   " + sentence + "   " + sentence + " " + sentence;
	const second = 6 + sentence.length;
	expect(segmentAt(text, 0)).toBe(0);
	expect(segmentAt(text, second - 1)).toBe(0);
	expect(segmentAt(text, second)).toBe(1);
	expect(segmentAt(text, text.length)).toBe(1);
});

test("translated audio exhausts the current segment's phrases before advancing", () => {
	const h = headers();
	h.set("X-Phrase", "0");
	h.set("X-Phrase-Count", "2");
	h.set("X-Next-Block", "1");
	h.set("X-Next-Segment", "0");
	expect(parsePosition(h).next).toEqual({ block: 0, segment: 3, phrase: 1 });
	h.set("X-Phrase", "1");
	expect(parsePosition(h).next).toEqual({ block: 1, segment: 0 });
	expect(() => parsePosition(h, { block: 0, segment: 3, phrase: 0 })).toThrow();
});
