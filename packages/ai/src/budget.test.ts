import { expect, test } from "bun:test";
import { Ledger, reserveSpeech } from "./budget";
test("simultaneous jobs and lost replies reserve the maximum until settlement", () => {
	const ledger = new Ledger(":memory:", 2.2);
	const one = ledger.reserve("book", "analysis", 8192);
	expect(() => ledger.reserve("other", "analysis", 8192)).toThrow();
	ledger.settle(one, { input: 10000, output: 5000 });
	expect(ledger.total()).toBe(270000);
	expect(() => ledger.settle(one, { input: 10000, output: 5000 })).toThrow();
	ledger.reserve("other", "analysis", 8192);
	ledger.close();
});
test("zero or malformed caps fail closed", () => {
	for (const cap of [0, NaN, -1, Infinity])
		expect(() => new Ledger(":memory:", cap).reserve("a", "a", 1)).toThrow();
});
test("development speech requires explicit authorization and counts prior attempts", async () => {
	const { mkdtemp, rm } = await import("node:fs/promises");
	const dir = await mkdtemp((await import("node:os")).tmpdir() + "/speech-");
	try {
		const path = dir + "/test.db";
		for (const cap of [undefined, "", "Infinity", "0"])
			expect(() => reserveSpeech(path, cap, "clip", 1)).toThrow();
		reserveSpeech(path, "5", "first", 4);
		expect(() => reserveSpeech(path, "5", "second", 2)).toThrow();
		reserveSpeech(path, "unlimited", "second", 2);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
