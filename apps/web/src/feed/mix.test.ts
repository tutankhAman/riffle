import { expect, test } from "bun:test";
import { mix } from "./mix";

const classics = Array.from({ length: 240 }, (_, i) => i);
const personal = Array.from({ length: 45 }, (_, i) => `private-${i}`);

test("surplus cards stay queued, including on short and empty pages", () => {
	expect(mix([], personal, 0)).toEqual([]);
	expect(mix([0], personal, 0)).toEqual([0]);
	expect(mix(classics.slice(0, 5), personal, 0)).toEqual([
		0,
		"private-0",
		1,
		2,
		3,
		4,
	]);
	expect(mix(classics.slice(0, 6), personal, 0)).toEqual([
		0,
		"private-0",
		1,
		2,
		3,
		4,
		"private-1",
		5,
	]);
	expect(mix(classics, [], 0)).toEqual(classics);
});

test("every partial or trimmed page agrees with the full feed through its last classic", () => {
	const full = mix(classics, personal, 0);
	expect(full.filter((x) => typeof x === "string")).toEqual(personal);
	for (let end = 1; end <= classics.length; end++) {
		const offset = Math.max(0, end - 75);
		const window = mix(classics.slice(offset, end), personal, offset);
		expect(window).toEqual(
			full.slice(full.indexOf(offset), full.indexOf(end - 1) + 1),
		);
	}
});
