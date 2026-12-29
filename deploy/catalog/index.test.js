import { test, expect } from "bun:test";
import { sha256 } from "../../catalog.lock.json";
import worker from "./index.js";

test("only reviewed archives reach R2", async () => {
	const url = "https://example.org/";
	for (const path of [
		"private/book/original",
		"0".repeat(64) + ".json.gz",
		sha256 + ".json.gz/extra",
	]) {
		expect((await worker.fetch(new Request(url + path), {})).status).toBe(404);
	}
	const archive = url + sha256 + ".json.gz";
	expect(
		(await worker.fetch(new Request(archive, { method: "POST" }), {})).status,
	).toBe(405);
	const get = async (key) => {
		expect(key).toBe("catalog/" + sha256 + ".json.gz");
		return { size: 2, body: "ok" };
	};
	const env = { MEDIA: { get, head: async () => ({ size: 2 }) } };
	expect(await (await worker.fetch(new Request(archive), env)).text()).toBe(
		"ok",
	);
	expect(
		(await worker.fetch(new Request(archive, { method: "HEAD" }), env)).body,
	).toBeNull();
});

test("catalog chunks use bounded offsets and the final chunk is short", async () => {
	const url = "https://example.org/" + sha256 + ".json.gz?part=";
	const env = {
		MEDIA: {
			get: async (key, { range }) => {
				expect(range).toEqual({ offset: 524288, length: 524288 });
				return { size: 524290, body: "ok" };
			},
		},
	};
	const result = await worker.fetch(new Request(url + "1"), env);
	expect(result.headers.get("Content-Length")).toBe("2");
	expect(await result.text()).toBe("ok");
	expect((await worker.fetch(new Request(url + "-1"), {})).status).toBe(400);
});
