import { readBounded, validId } from "./shared";

export type QueueOptions = {
	accountId: string;
	queueId: string;
	token: string;
	fetch?: (url: string, init: RequestInit) => Promise<Response>;
};
export type Delivery = {
	jobId: string;
	leaseId: string;
	attempts: number;
};
export type PullOptions = { batchSize?: number; visibilityTimeoutMs?: number };

function object(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function integer(value: unknown, min: number, max: number): value is number {
	return (
		typeof value === "number" &&
		Number.isSafeInteger(value) &&
		value >= min &&
		value <= max
	);
}
function validJob(value: unknown): value is string {
	return (
		typeof value === "string" &&
		/^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,127}$/.test(value)
	);
}
function validLease(value: unknown): value is string {
	return typeof value === "string" && /^[!-~]{1,4096}$/.test(value);
}
function decode(message: unknown): Delivery {
	if (
		!object(message) ||
		!validLease(message.lease_id) ||
		!integer(message.attempts, 0, Number.MAX_SAFE_INTEGER) ||
		typeof message.body !== "string" ||
		message.body.length > 512
	)
		throw new Error("Queue invalid message");
	let payload: unknown;
	try {
		payload = JSON.parse(message.body);
	} catch {
		throw new Error("Queue invalid message");
	}
	if (
		!object(payload) ||
		payload.version !== 1 ||
		!validJob(payload.jobId) ||
		Object.keys(payload).length !== 2
	)
		throw new Error("Queue invalid message");
	return {
		jobId: payload.jobId,
		leaseId: message.lease_id,
		attempts: message.attempts,
	};
}

export class CloudflareQueue {
	#endpoint: string;
	#token: string;
	#fetch: NonNullable<QueueOptions["fetch"]>;
	constructor({ accountId, queueId, token, fetch: send }: QueueOptions) {
		if (
			!validId(accountId) ||
			!validId(queueId) ||
			typeof token !== "string" ||
			!/^[!-~]{1,4096}$/.test(token)
		)
			throw new Error("Queue invalid configuration");
		this.#token = token;
		this.#endpoint =
			"https://api.cloudflare.com/client/v4/accounts/" +
			accountId +
			"/queues/" +
			queueId +
			"/messages";
		this.#fetch = send ?? fetch;
	}
	async #post(path: "" | "/pull" | "/ack", body: unknown) {
		let reply: unknown;
		let status = 0;
		try {
			const response = await this.#fetch(this.#endpoint + path, {
				method: "POST",
				redirect: "error",
				signal: AbortSignal.timeout(15000),
				headers: {
					authorization: "Bearer " + this.#token,
					"content-type": "application/json",
				},
				body: JSON.stringify(body),
			});
			if (!response.ok || !response.body) {
				status = response.status;
				await response.body?.cancel();
			} else {
				const bytes = await readBounded(response.body, 1024 * 1024);
				reply = JSON.parse(
					new TextDecoder("utf-8", { fatal: true }).decode(bytes),
				);
			}
		} catch {
			throw new Error("Queue request failed");
		}
		if (status) throw new Error("Queue request failed (HTTP " + status + ")");
		if (!object(reply) || reply.success !== true)
			throw new Error("Queue request rejected");
		return reply.result;
	}
	async publish(jobId: string): Promise<void> {
		if (!validJob(jobId)) throw new Error("Queue invalid job");
		// Cloudflare returns text verbatim to HTTP consumers. JSON content type would require base64 decoding.
		await this.#post("", {
			content_type: "text",
			body: JSON.stringify({ version: 1, jobId }),
		});
	}
	async pull({
		batchSize = 1,
		visibilityTimeoutMs = 120000,
	}: PullOptions = {}): Promise<Delivery[]> {
		if (
			!integer(batchSize, 1, 100) ||
			!integer(visibilityTimeoutMs, 1000, 43200000)
		)
			throw new Error("Queue invalid pull limits");
		const result = await this.#post("/pull", {
			batch_size: batchSize,
			visibility_timeout_ms: visibilityTimeoutMs,
		});
		if (
			!object(result) ||
			!Array.isArray(result.messages) ||
			result.messages.length > batchSize
		)
			throw new Error("Queue invalid response");
		return result.messages.map(decode);
	}
	async ack(leaseId: string): Promise<void> {
		if (!validLease(leaseId)) throw new Error("Queue invalid lease");
		const result = await this.#post("/ack", {
			acks: [{ lease_id: leaseId }],
			retries: [],
		});
		if (!object(result) || result.ackCount !== 1)
			throw new Error("Queue unconfirmed acknowledgment");
	}
	async retry(leaseId: string, delaySeconds: number): Promise<void> {
		if (!validLease(leaseId) || !integer(delaySeconds, 0, 86400))
			throw new Error("Queue invalid retry");
		const result = await this.#post("/ack", {
			acks: [],
			retries: [{ lease_id: leaseId, delay_seconds: delaySeconds }],
		});
		if (!object(result) || result.retryCount !== 1)
			throw new Error("Queue unconfirmed retry");
	}
}
