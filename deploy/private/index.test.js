import { expect, test, spyOn } from "bun:test";
import worker from "./index.js";
import config from "../../vercel.json";

const origin = "https://riffle.aamn.dev";
test("the import queue posts directly, reschedules pending work once and rejects redirects", async () => {
	const body = { type: "process", id: crypto.randomUUID() };
	const batch = { messages: [{ body }] };
	const sent = [];
	const env = {
		GATEWAY_KEY: "test",
		IMPORTS: { send: (...args) => sent.push(args) },
	};
	const send = spyOn(globalThis, "fetch");
	try {
		for (const status of [202, 204, 308]) {
			send.mockResolvedValueOnce(new Response(null, { status }));
			const processJob = worker.queue(batch, env);
			if (status === 308)
				await expect(processJob).rejects.toThrow("Import callback 308");
			else await processJob;
			expect(send).toHaveBeenLastCalledWith(
				origin + "/v1/internal/import",
				expect.objectContaining({
					method: "POST",
					redirect: "manual",
					body: JSON.stringify(body),
				}),
			);
			expect(sent).toEqual([[body, { delaySeconds: 5 }]]);
		}
	} finally {
		send.mockRestore();
	}
});
test("only legacy browser routes redirect, preserving the path and query", () => {
	const [rule] = config.redirects;
	expect(rule.has).toEqual([
		{ type: "host", value: "riffle-gamma.vercel.app" },
	]);
	const matcher = new RegExp("^" + rule.source.replace(":path", "") + "$");
	for (const path of [
		"/api/auth/get-session",
		"/v1/internal/import",
		"/v1/feed",
		"/api",
		"/v1",
	])
		expect(matcher.test(path)).toBe(false);
	for (const path of [
		"/",
		"/volume/pride-and-prejudice-v1-1/0?resume",
		"/friends/join/123",
	]) {
		const url = new URL(path, origin);
		expect(
			url.pathname.replace(matcher, rule.destination.replace(":path", "$1")) +
				url.search,
		).toBe(origin + path);
	}
});
