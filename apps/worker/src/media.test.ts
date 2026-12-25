import { expect, test } from "bun:test";
import type { Database } from "@riffle/db";
import type { Store } from "@riffle/infrastructure";
import { runClip } from "@riffle/media/jobs";

test("invalid job payloads never reach storage, the database or a voice provider", async () => {
	const job: Parameters<typeof runClip>[1] = {
		id: "a".repeat(64),
		kind: "flux",
		lease: "lease",
		status: "running",
		editionId: "sample-v1",
		attempts: 1,
		input: "",
		available: new Date(),
		createdAt: new Date(),
		updatedAt: new Date(),
		output: null,
		error: null,
	};
	// These sentinels throw on any dependency access, even a read-only operation.
	const unexpected = () => {
		throw new Error("Unexpected external operation");
	};
	const db = new Proxy({} as Database, { get: unexpected });
	const store = new Proxy({} as Store, { get: unexpected });
	for (const input of [
		"{",
		"null",
		"[]",
		'{"locale":"fr","ideaId":"a"}',
		'{"locale":"en","ideaId":"a","text":"private"}',
	]) {
		await expect(
			runClip(db, { ...job, input }, store, unexpected),
		).rejects.toThrow("Clip unavailable");
	}
});
