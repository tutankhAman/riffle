import { expect, test } from "bun:test";
import { explored, paragraphRanges, progress, union } from "./progress";

test("idea completion and source coverage use independent denominators", () => {
	const ideas = Array.from({ length: 48 }, (_, i) => String(i));
	expect(
		progress({
			ideas,
			finished: new Set(ideas.slice(0, 12)),
			spans: [
				{ start: 0, end: 400 },
				{ start: 100, end: 600 },
			],
			total: 10000,
		}),
	).toEqual({ count: 12, ideasPercent: 25, units: 600, sourcePercent: 6 });
});
test("translation replay and adjacent intervals cannot double-count text", () => {
	const source = paragraphRanges(["🌒", "cafe\u0301"]);
	expect(union([...source, ...source])).toEqual([{ start: 0, end: 5 }]);
	expect(() => union([{ start: 5, end: 3 }])).toThrow();
	expect(
		progress({ ideas: [], finished: new Set(), spans: source, total: null })
			.sourcePercent,
	).toBeNull();
});
test("empty and incomplete exposure never finish an idea", () => {
	expect(explored([], new Set())).toBe(false);
	expect(explored(["a", "b"], new Set(["b"]))).toBe(false);
	expect(explored(["a", "b"], new Set(["b", "a"]))).toBe(true);
});
