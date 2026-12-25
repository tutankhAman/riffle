import { expect, test } from "bun:test";
import { Ledger } from "./budget";
test("simultaneous jobs and lost replies reserve the maximum until settlement", () => {
	const ledger = new Ledger(":memory:", 2.2);
	const one = ledger.reserve("book", "analysis", 8192);
	expect(() => ledger.reserve("other", "analysis", 8192)).toThrow();
	ledger.settle(one, { input: 10000, output: 5000 });
	expect(ledger.total()).toBe(270000);
	expect(() => ledger.settle(one, { input: 0, output: 0 })).toThrow();
	ledger.reserve("other", "analysis", 8192);
	ledger.close();
});
test("zero or malformed caps fail closed", () => {
	for (const cap of [0, NaN, -1, Infinity])
		expect(() => new Ledger(":memory:", cap).reserve("a", "a", 1)).toThrow();
});
