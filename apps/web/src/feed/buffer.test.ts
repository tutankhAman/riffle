import { test, expect } from "bun:test";
import { conserve, bufferSize } from "./buffer";
test("the prefetch buffer adapts to swipe cadence without running away", () => {
	expect(bufferSize(80, 200, false)).toBe(5);
	expect(bufferSize(80, 500, true)).toBe(3);
	expect(bufferSize(800, 150, false)).toBe(8);
	expect(bufferSize(6000, 1, false)).toBe(10);
	expect(conserve({ connection: { saveData: true } })).toBe(true);
	expect(conserve({ connection: { effectiveType: "3g" } })).toBe(true);
	expect(conserve({ deviceMemory: 2 })).toBe(true);
	expect(conserve({})).toBe(false);
});
