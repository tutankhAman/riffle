import { test, expect } from "bun:test";
import worker from "./index.js";
import art from "../../apps/web/src/feed/art.json";

test("the public Worker never reads arbitrary R2 paths", async () => {
	for (const key of [
		"private/book",
		"narration/live/example.mp3",
		"public-audio/questions/unknown.mp3",
		"archive/test.png",
	]) {
		const result = await worker.fetch(
			new Request("https://example.com/" + key),
			{},
		);
		expect(result.status).toBe(404);
	}
});
test("range requests return only requested bytes and never cache a partial response", async () => {
	const key = Object.values(art)[0].covers;
	const request = new Request("https://example.com/" + key, {
		headers: { Range: "bytes=1-2" },
	});
	const prev = globalThis.caches;
	let saved;
	globalThis.caches = {
		default: {
			match: async () => undefined,
			put: async (_, v) => {
				saved = v.status;
			},
		},
	};
	try {
		const bytes = new Uint8Array([5, 6, 7, 8]);
		const result = await worker.fetch(request, {
			MEDIA: {
				get: async () => ({ body: bytes, httpEtag: '"etag"', size: 4 }),
			},
		});
		expect(result.status).toBe(206);
		expect(result.headers.get("content-range")).toBe("bytes 1-2/4");
		expect([...(await result.bytes())]).toEqual([6, 7]);
		expect(saved).not.toBe(206);
	} finally {
		globalThis.caches = prev;
	}
});

test("the Worker handles suffix, HEAD, invalid and cached ranges", async () => {
	const url = "https://example.com/" + Object.values(art)[0].prints;
	const prev = globalThis.caches;
	const full = () =>
		new Response(new Uint8Array([5, 6, 7, 8]), {
			headers: { "content-length": "4", etag: '"v"' },
		});
	globalThis.caches = { default: { match: async () => full() } };
	try {
		const get = (range) =>
			worker.fetch(new Request(url, { headers: { range } }), {});
		expect([...(await (await get("bytes=-2")).bytes())]).toEqual([7, 8]);
		expect((await get("bytes=6-")).status).toBe(416);
		expect((await get("bytes=1-")).headers.get("content-length")).toBe("3");
		expect(
			(await worker.fetch(new Request(url, { method: "HEAD" }), {})).body,
		).toBeNull();
		expect(
			(await worker.fetch(new Request(url, { method: "POST" }), {})).status,
		).toBe(405);
	} finally {
		globalThis.caches = prev;
	}
});
