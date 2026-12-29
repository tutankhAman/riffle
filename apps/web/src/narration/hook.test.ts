import { expect, test } from "bun:test";
import { probeHook, prepareHook, nextRecording } from "./hook";

function fixture(statuses: number[]) {
	const calls: string[] = [];
	const send = async (_url: string, init: RequestInit) => {
		calls.push(init.method ?? "GET");
		const status = statuses.shift();
		if (!status) throw Error("unexpected request");
		return new Response(status === 200 ? "fixture" : null, {
			status,
			headers: { "Content-Type": "audio/mpeg" },
		});
	};
	return { calls, send };
}
const url = "/v1/audio/idea/en";
test("a speculative cache miss is only a GET", async () => {
	const { calls, send } = fixture([404]);
	expect(await probeHook(url, new AbortController().signal, send)).toBeNull();
	expect(calls).toEqual(["GET"]);
});
test("explicit play queues once and polls for the ready recording", async () => {
	const { calls, send } = fixture([202, 404, 404, 200]);
	const blob = await prepareHook(
		url,
		new AbortController().signal,
		send,
		async () => {},
	);
	expect(await blob.text()).toBe("fixture");
	expect(calls).toEqual(["POST", "GET", "GET", "GET"]);
});
test("a fresh stream is forwarded immediately without a follow-up GET", async () => {
	const { calls, send } = fixture([200]);
	const result = await prepareHook(url, new AbortController().signal, send);
	expect(result).toBeInstanceOf(Response);
	expect(await result.text()).toBe("fixture");
	expect(calls).toEqual(["POST"]);
});
test("a legacy ready response needs just one retrieval", async () => {
	const { calls, send: fixtureSend } = fixture([200, 200]);
	const send = async (url: string, init: RequestInit) => {
		const result = await fixtureSend(url, init);
		return init.method === "POST" ? Response.json({ ready: true }) : result;
	};
	await prepareHook(url, new AbortController().signal, send, async () => {
		throw Error("unexpected delay");
	});
	expect(calls).toEqual(["POST", "GET"]);
});
test("switching cards cancels a queued retrieval before the next poll", async () => {
	const { calls, send } = fixture([202]);
	const controller = new AbortController();
	await expect(
		prepareHook(url, controller.signal, send, async () => {
			controller.abort();
		}),
	).rejects.toThrow();
	expect(calls).toEqual(["POST"]);
});
test("unavailable service and non-audio responses never become playable clips", async () => {
	const { calls, send } = fixture([503]);
	const signal = new AbortController().signal;
	await expect(probeHook(url, signal, send)).rejects.toThrow();
	expect(calls).toEqual(["GET"]);
	await expect(
		probeHook(url, signal, async () => Response.json({})),
	).rejects.toThrow();
});

test("a queued job that never finishes stops polling without another POST", async () => {
	const { calls, send } = fixture([202, ...Array<number>(40).fill(404)]);
	await expect(
		prepareHook(url, new AbortController().signal, send, async () => {}),
	).rejects.toThrow("pending");
	expect(calls.filter((method) => method === "POST")).toHaveLength(1);
	expect(calls.filter((method) => method === "GET")).toHaveLength(40);
});
test("a cached 404 cannot mask newly available audio during polling", async () => {
	let cache: RequestCache | undefined;
	await probeHook(url, new AbortController().signal, async (_url, init) => {
		cache = init.cache;
		return new Response(null, { status: 404 });
	});
	expect(cache).toBe("no-store");
});

test("prefetch joins one GET, never synthesizes and releases the consumed clip", async () => {
	const { calls, send } = fixture([200, 404, 200]);
	const next = nextRecording(send);
	const signal = new AbortController().signal;
	next.warm(url);
	next.warm(url);
	expect((await next.take(url, signal))?.size).toBeGreaterThan(0);
	expect(calls).toEqual(["GET"]);
	next.warm(url);
	expect((await next.take(url, signal))?.size).toBeGreaterThan(0);
	expect(calls).toEqual(["GET", "GET", "GET"]);
});
