import { expect, test } from "bun:test";
import type { Database } from "@riffle/db";
import { Blocked, tick, type Job } from "./loop";

const db = {} as Database;
const job: Job = {
	id: "task",
	editionId: "book-v1",
	kind: "parse",
	status: "running",
	input: "private/book",
	lease: crypto.randomUUID(),
	attempts: 1,
	output: null,
	error: null,
	available: new Date(),
	createdAt: new Date(),
	updatedAt: new Date(),
};
function harness() {
	const events: string[] = [];
	const results: unknown[] = [];
	const repo = {
		pending: async () => [{ id: "task" }],
		dispatched: async (_db: Database, id: string) => {
			events.push("sent " + id);
		},
		claim: async (_db: Database, id: string): Promise<Job | undefined> => {
			events.push("claim " + id);
			return job;
		},
		finish: async (
			_db: Database,
			claimed: { lease: string },
			result: unknown,
		) => {
			events.push("finish " + claimed.lease);
			results.push(result);
			return true;
		},
	};
	const queue = {
		publish: async (id: string) => {
			events.push("publish " + id);
		},
		pull: async () => [{ jobId: "task", leaseId: "delivery", attempts: 1 }],
		ack: async (id: string) => {
			events.push("ack " + id);
		},
	};
	const run = async (claimed: Job) => {
		events.push("run " + claimed.id);
		return "output/key";
	};
	return { events, results, repo, queue, run };
}

test("remote dispatch sends only IDs and acknowledges after durable success", async () => {
	const { events, results, repo, queue, run } = harness();
	expect(await tick(db, run, queue, repo)).toBe(true);
	expect(events).toEqual([
		"publish task",
		"sent task",
		"claim task",
		"run task",
		"finish " + job.lease,
		"ack delivery",
	]);
	expect(results).toEqual([{ output: "output/key" }]);
});

test("local work skips locked rows and never dispatches", async () => {
	const { events, repo, run } = harness();
	repo.pending = async () => [{ id: "busy" }, { id: "task" }];
	repo.claim = async (_, id) => (id === "busy" ? undefined : job);
	expect(await tick(db, run, undefined, repo)).toBe(true);
	expect(events).toEqual(["run task", "finish " + job.lease]);
	repo.pending = async () => [];
	expect(await tick(db, run, undefined, repo)).toBe(false);
});

test("duplicates are acknowledged without running the handler", async () => {
	const { events, repo, queue, run } = harness();
	repo.pending = async () => [];
	repo.claim = async () => undefined;
	await tick(db, run, queue, repo);
	expect(events).toEqual(["ack delivery"]);
});

test("expired leases and failed commits never acknowledge or finish twice", async () => {
	for (const lost of [true, false]) {
		const { events, repo, queue, run } = harness();
		repo.finish = async () => {
			events.push("commit");
			if (lost) return false;
			throw Error("rollback");
		};
		const result = tick(db, run, queue, repo);
		if (lost) await result;
		else await expect(result).rejects.toThrow("rollback");
		expect(events.filter((e) => e === "commit")).toHaveLength(1);
		expect(events).not.toContain("ack delivery");
	}
});

test("a failed publish leaves its outbox row due", async () => {
	const { events, repo, queue, run } = harness();
	queue.publish = async () => {
		throw Error("offline");
	};
	await expect(tick(db, run, queue, repo)).rejects.toThrow("offline");
	expect(events).not.toContain("sent task");
});

test("store only safe failure codes and use the outbox for durable retries", async () => {
	for (const [failure, error, retry] of [
		[new Blocked("ocr_required"), "ocr_required", false],
		[new Blocked("private/book"), "blocked", false],
		[Error("Clip unavailable"), "invalid_input", false],
		[Error("Speech HTTP 403"), "provider_disabled", false],
		[
			Error("Invalid or incomplete analysis proposals"),
			"invalid_output",
			false,
		],
		[Error("Analysis timed out"), "timeout", true],
		[Error("Speech HTTP 503"), "processing_failed", true],
		[Error("Speech HTTP 402"), "budget_exhausted", false],
		[Error("105B budget exhausted"), "budget_exhausted", false],
		[Error("Invalid analysis request"), "invalid_input", false],
		[Error("Analysis provider returned HTTP 429"), "rate_limited", true],
		[Error("confidential book content"), "processing_failed", true],
	] as const) {
		const { events, results, repo, queue } = harness();
		await tick(
			db,
			async () => {
				throw failure;
			},
			queue,
			repo,
		);
		expect(results).toEqual([{ error, retry }]);
		expect(events.slice(-2)).toEqual(["finish " + job.lease, "ack delivery"]);
	}
});

test("remote workers poll without local work and report an empty queue as idle", async () => {
	const { events, repo, queue, run } = harness();
	repo.pending = async () => [];
	queue.pull = async () => [];
	expect(await tick(db, run, queue, repo)).toBe(false);
	expect(events).toEqual([]);
});
