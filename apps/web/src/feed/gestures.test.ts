import { expect, test } from "bun:test";
import { resolveDrag } from "./gestures";
test("near-diagonal, short and reverse drags never expand a story", () => {
	for (const [x, y] of [
		[10, 5],
		[-60, 0],
		[90, 10],
		[-100, 100],
		[-100, -80],
	] as const)
		expect(resolveDrag(x, y)).toBe("ignore");
	expect(resolveDrag(89, -110)).toBe("next");
	expect(resolveDrag(30, 100)).toBe("previous");
	expect(resolveDrag(-150, 20)).toBe("expand");
});
