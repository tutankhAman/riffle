import { expect, test } from "bun:test";
import { CloudflareQueue } from "./queue";
const options = {
	accountId: "a".repeat(32),
	queueId: "b".repeat(32),
	token: "mock-token",
};
const lease = "fake.lease-1";
const jobId = "job_23";
const body = JSON.stringify({ version: 1, jobId });
const message = { body, attempts: 2, lease_id: lease };
const ok = (result?: unknown) => Response.json({ success: true, result });
test("only publishes a job reference and explicitly settles leases after processing", async () => {
	const requests: unknown[] = [];
	const replies = [
		ok(),
		ok({ messages: [message] }),
		ok({ retryCount: 1, ackCount: 0 }),
		ok({ messages: [{ ...message, lease_id: "next" }] }),
		ok({ ackCount: 1, retryCount: 0 }),
		ok({ messages: [] }),
	];
	const queue = new CloudflareQueue({
		...options,
		fetch: async (url, init) => {
			const headers = new Headers(init.headers);
			requests.push([
				url,
				JSON.parse(String(init.body)),
				headers.get("authorization"),
				init.method,
				init.redirect,
				init.signal instanceof AbortSignal,
			]);
			return replies.shift() ?? new Response(null, { status: 500 });
		},
	});
	await queue.publish(jobId);
	expect(await queue.pull()).toEqual([{ jobId, leaseId: lease, attempts: 2 }]);
	expect(requests.length).toBe(2);
	await queue.retry(lease, 15);
	await queue.pull({ batchSize: 2, visibilityTimeoutMs: 30000 });
	await queue.ack("next");
	expect(await queue.pull()).toEqual([]);
	const base =
		"https://api.cloudflare.com/client/v4/accounts/" +
		options.accountId +
		"/queues/" +
		options.queueId +
		"/messages";
	const config = ["Bearer mock-token", "POST", "error", true];
	expect(requests).toEqual([
		[base, { content_type: "text", body }, ...config],
		[
			base + "/pull",
			{ batch_size: 1, visibility_timeout_ms: 120000 },
			...config,
		],
		[
			base + "/ack",
			{ acks: [], retries: [{ lease_id: lease, delay_seconds: 15 }] },
			...config,
		],
		[
			base + "/pull",
			{ batch_size: 2, visibility_timeout_ms: 30000 },
			...config,
		],
		[base + "/ack", { acks: [{ lease_id: "next" }], retries: [] }, ...config],
		[
			base + "/pull",
			{ batch_size: 1, visibility_timeout_ms: 120000 },
			...config,
		],
	]);
});
test("invalid limits or unsafe identifiers never reach the network", async () => {
	let calls = 0;
	const queue = new CloudflareQueue({
		...options,
		fetch: async () => {
			calls++;
			return ok();
		},
	});
	for (const batchSize of [0, 101, 1.5])
		await expect(queue.pull({ batchSize })).rejects.toThrow();
	for (const visibilityTimeoutMs of [0, 43200001, NaN])
		await expect(queue.pull({ visibilityTimeoutMs })).rejects.toThrow();
	for (const delay of [-1, 86401, 0.1])
		await expect(queue.retry(lease, delay)).rejects.toThrow();
	await expect(queue.ack("")).rejects.toThrow();
	await expect(queue.publish("a private source paragraph")).rejects.toThrow();
	expect(calls).toBe(0);
});
test("failed requests and invalid acknowledgments leak no diagnostics and never retry", async () => {
	for (const response of [
		() => new Response("secret", { status: 429 }),
		() => Response.json({ success: false, errors: ["secret"] }),
		() => new Response("secret"),
		() => ok({ ackCount: 0 }),
		() => {
			throw new Error("secret");
		},
	]) {
		let calls = 0;
		const queue = new CloudflareQueue({
			...options,
			fetch: async () => {
				calls++;
				return response();
			},
		});
		await expect(queue.ack(lease)).rejects.toThrow(
			/^Queue [a-z ]+( \(HTTP 429\))?$/,
		);
		expect(calls).toBe(1);
	}
});
test("unknown versions and private payloads are never dispatched or acknowledged", async () => {
	for (const invalid of [
		{ version: 2, jobId },
		{ version: 1, jobId, text: "secret" },
		{ version: 1, jobId: "" },
	]) {
		let calls = 0;
		const queue = new CloudflareQueue({
			...options,
			fetch: async () => {
				calls++;
				return ok({
					messages: [{ ...message, body: JSON.stringify(invalid) }],
				});
			},
		});
		await expect(queue.pull()).rejects.toThrow("Queue");
		expect(calls).toBe(1);
	}
});

test("oversized responses are canceled before parsing or dispatching messages", async () => {
	let canceled = false;
	const queue = new CloudflareQueue({
		...options,
		fetch: async () =>
			new Response(
				new ReadableStream({
					start(controller) {
						controller.enqueue(new Uint8Array(1024 * 1024 + 1));
					},
					cancel() {
						canceled = true;
					},
				}),
			),
	});
	await expect(queue.pull()).rejects.toThrow("Queue request failed");
	expect(canceled).toBeTrue();
});
test("a stale retry lease cannot masquerade as a successful retry", async () => {
	const queue = new CloudflareQueue({
		...options,
		fetch: async () => ok({ retryCount: 0, ackCount: 1 }),
	});
	await expect(queue.retry(lease, 86400)).rejects.toThrow(
		"Queue unconfirmed retry",
	);
});
