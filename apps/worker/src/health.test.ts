import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Ledger, reserveSpeech } from "@riffle/ai/budget";
import { report } from "./health";
const jobs = {
	dead: 0,
	overdueQueued: 0,
	retriedQueued: 0,
	expiredLeases: 0,
	running: 1,
};
test("local health detects limits, stalled jobs and unreadable ledgers without revealing content", () => {
	const dir = mkdtempSync(join(tmpdir(), "riffle-health-"));
	try {
		const env = {
			RIFFLE_105B_LIMIT_INR: "2",
			RIFFLE_DEEPGRAM_CHARACTER_LIMIT: "10",
			RIFFLE_PRISM_LIMIT_INR: "1",
			RIFFLE_BULBUL_LIMIT_INR: "1",
		};
		expect(report(jobs, dir, env).alerts).toEqual([]);
		expect(readdirSync(dir)).toEqual([]);
		const ledger = new Ledger(join(dir, "105b.sqlite"), 2);
		ledger.reserve("sensitive", "analysis", 8192);
		ledger.close();
		reserveSpeech(join(dir, "flux.sqlite"), "10", "sensitive", 8);
		const b = new Database(join(dir, "bulbul.sqlite"));
		b.exec(
			"create table attempts(micro_inr integer); insert into attempts values (1000000)",
		);
		b.close();
		const p = new Database(join(dir, "prism.sqlite"));
		p.exec(
			"create table prism_calls(amount integer); insert into prism_calls values (799999)",
		);
		p.close();
		expect(
			report(jobs, dir, { ...env, RIFFLE_LOCAL_LIMIT_INR: "3" }).budgets.local,
		).toEqual({
			unit: "microINR",
			status: "exhausted",
			used: 3618623,
			limit: 3000000,
		});
		expect(
			report(jobs, dir, { RIFFLE_LOCAL_LIMIT_INR: "0100" }).budgets.local
				?.limit,
		).toBe(100000000);
		const snapshot = report(
			{
				...jobs,
				dead: 1,
				expiredLeases: 1,
				overdueQueued: 1,
				retriedQueued: 1,
			},
			dir,
			env,
		);
		expect(snapshot.alerts.sort()).toEqual([
			"105b:warning",
			"bulbul:exhausted",
			"dead",
			"expiredLeases",
			"flux:warning",
			"overdueQueued",
			"retriedQueued",
		]);
		expect(JSON.stringify(snapshot)).not.toContain("sensitive");
		expect(
			report(jobs, dir, { RIFFLE_DEEPGRAM_CHARACTER_LIMIT: "unlimited" })
				.alerts,
		).toEqual([]);
		writeFileSync(join(dir, "prism.sqlite"), "sensitive");
		expect(report(jobs, dir, env).alerts).toContain("prism:unreadable");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
