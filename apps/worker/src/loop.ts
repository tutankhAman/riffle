import type { Database } from "@riffle/db";
import type { claim } from "@riffle/db/jobs";
import type { CloudflareQueue } from "@riffle/infrastructure";

export type Job = NonNullable<Awaited<ReturnType<typeof claim>>>;
type Repository = Pick<
	typeof import("@riffle/db/jobs"),
	"pending" | "dispatched" | "claim" | "finish"
>;
type Queue = Pick<CloudflareQueue, "publish" | "pull" | "ack">;

const approved = new Set([
	"invalid_input",
	"budget_exhausted",
	"review_required",
	"ocr_required",
	"provider_disabled",
	"invalid_output",
	"withdrawn",
]);

// Neither provider responses nor untrusted document text belong in job records.
export class Blocked extends Error {
	readonly code: string;
	constructor(code: string) {
		super(approved.has(code) ? code : "blocked");
		this.code = this.message;
		this.name = "Blocked";
	}
}

function failure(cause: unknown) {
	if (cause instanceof Blocked) return { error: cause.code, retry: false };
	const message = cause instanceof Error ? cause.message : "";
	const status = Number(/\bHTTP (\d{3})\b/.exec(message)?.[1]);
	if (status === 402 || message === "105B budget exhausted")
		return { error: "budget_exhausted", retry: false };
	if (status === 429) return { error: "rate_limited", retry: true };
	if (
		status === 408 ||
		(cause instanceof Error && cause.name === "TimeoutError") ||
		message === "Analysis timed out"
	)
		return { error: "timeout", retry: true };
	if (
		status === 401 ||
		status === 403 ||
		message === "Development speech disabled" ||
		message === "Live Bulbul budget unavailable" ||
		message === "105B spending disabled"
	)
		return { error: "provider_disabled", retry: false };
	if (
		message === "Invalid or incomplete analysis proposals" ||
		message === "Missing or invalid analysis usage" ||
		message === "Invalid or duplicate 105B receipt"
	)
		return { error: "invalid_output", retry: false };
	if (
		cause instanceof SyntaxError ||
		(cause instanceof Error && cause.name === "ZodError") ||
		/^Invalid (input|analysis request|Flux input|Bulbul input|105B output limit|object (key|size|type))\b/i.test(
			message,
		) ||
		message === "Analysis chunk too large" ||
		message === "Clip unavailable" ||
		(status >= 400 && status < 500)
	)
		return { error: "invalid_input", retry: false };
	return { error: "processing_failed", retry: true };
}

export async function tick(
	db: Database,
	run: (job: Job) => Promise<string>,
	queue?: Queue,
	repository?: Repository,
): Promise<boolean> {
	const jobs = repository ?? (await import("@riffle/db/jobs"));
	const due = await jobs.pending(db);
	async function execute(job: Job) {
		let result: Parameters<Repository["finish"]>[2];
		try {
			result = { output: await run(job) };
		} catch (cause) {
			result = failure(cause);
		}
		// A failed transaction must never become a second completion attempt.
		return jobs.finish(db, job, result);
	}

	if (!queue) {
		for (const { id } of due) {
			const job = await jobs.claim(db, id);
			if (!job) continue;
			await execute(job);
			return true;
		}
		return false;
	}

	for (const { id } of due) {
		await queue.publish(id);
		await jobs.dispatched(db, id);
	}
	// Allow the three-minute DB lease to expire before queue redelivery.
	const [delivery] = await queue.pull({
		batchSize: 1,
		visibilityTimeoutMs: 210000,
	});
	if (!delivery) return due.length > 0;
	const job = await jobs.claim(db, delivery.jobId);
	// An unclaimable duplicate has no work here. For a retry, finish atomically
	// schedules the next outbox delivery, so the queue must not also retry it.
	if (!job || (await execute(job))) await queue.ack(delivery.leaseId);
	return true;
}
