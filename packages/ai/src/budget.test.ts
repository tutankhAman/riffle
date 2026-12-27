import { expect, test } from "bun:test";
import { Ledger, reserveReading, reserveSpeech } from "./budget";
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

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { localSpend, withLocalBudget, BudgetExhausted } from "./localBudget";
import { reserveBulbul } from "./speech";
import { speechLimit } from "./budget";

test("publication and reading share a strict decimal allowance within the local cap", () => {
	const dir = mkdtempSync(join(tmpdir(), "riffle-reading-"));
	const path = join(dir, "reading.sqlite");
	const old = process.env.RIFFLE_LOCAL_LIMIT_INR;
	try {
		process.env.RIFFLE_LOCAL_LIMIT_INR = "1";
		for (const limit of ["", "0", "1e2", "0x10", "1.0000001", "-1", " 1"])
			expect(() => reserveReading("voice", 1, path, limit)).toThrow();
		for (const amount of [0, -1, 0.1, NaN])
			expect(() => reserveReading("dictate", amount, path, "1")).toThrow();
		expect(localSpend(dir)).toBe(0);
		reserveReading("embeddings", 100000, path, "0.100001");
		reserveReading("translate", 1, path, "0.100001");
		expect(() => reserveReading("dictate", 1, path, "0.100001")).toThrow(
			"exhausted",
		);
		reserveReading("saaras", 899999, path, "2");
		expect(() => reserveReading("dubbing", 1, path, "2")).toThrow(
			BudgetExhausted,
		);
		expect(localSpend(dir)).toBe(1000000);
	} finally {
		if (old === undefined) delete process.env.RIFFLE_LOCAL_LIMIT_INR;
		else process.env.RIFFLE_LOCAL_LIMIT_INR = old;
		rmSync(dir, { recursive: true, force: true });
	}
});

test("one local cap includes historical service costs, settlements and failed attempts", () => {
	const dir = mkdtempSync(join(tmpdir(), "riffle-limit-"));
	const old = process.env.RIFFLE_LOCAL_LIMIT_INR;
	const analysis = new Ledger(join(dir, "105b.sqlite"), 100);
	try {
		process.env.RIFFLE_LOCAL_LIMIT_INR = "2";
		const id = analysis.reserve("test", "ideas", 1000);
		const db = new Database(join(dir, "prism.sqlite"));
		db.exec(
			"create table prism_calls(amount integer);insert into prism_calls values(100000)",
		);
		db.close();
		const path = join(dir, "bulbul.sqlite");
		const clip = {
			text: "x".repeat(150),
			locale: "en" as const,
			scope: "book",
			idea: "0",
		};
		expect(() => reserveBulbul(path, "100", clip)).toThrow(BudgetExhausted);
		analysis.settle(id, { input: 1000, output: 100 });
		reserveBulbul(path, "100", clip);
		expect(localSpend(dir)).toBe(475000);
		expect(() => analysis.reserve("test", "ideas", 1000)).toThrow(
			BudgetExhausted,
		);
		expect(() => withLocalBudget(path, 1, () => true, "NaN")).toThrow();
		expect(() => withLocalBudget(path, 1, () => true, "0")).toThrow(
			BudgetExhausted,
		);
		expect(speechLimit("unlimited")).toBe(Number.MAX_SAFE_INTEGER);
		reserveSpeech(join(dir, "flux.sqlite"), "unlimited", "clip", 10000);
		expect(localSpend(dir)).toBe(475000);
	} finally {
		if (old === undefined) delete process.env.RIFFLE_LOCAL_LIMIT_INR;
		else process.env.RIFFLE_LOCAL_LIMIT_INR = old;
		analysis.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
