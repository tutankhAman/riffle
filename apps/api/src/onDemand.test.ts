import { test, expect } from "bun:test";
import { narrationCache } from "./onDemand";

const frame = new Uint8Array(144 * 6);
for (let i = 0; i < frame.length; i += 144) frame.set([255, 243, 100, 196], i);
function setup(withdrawDuringUpload = false) {
	const files = new Map<string, Uint8Array>();
	let calls = 0;
	let permitted = true;
	const cache = narrationCache({
		get: async (k) => files.get(k) ?? null,
		put: async (k, v) => {
			files.set(k, v);
			if (withdrawDuringUpload) permitted = false;
		},
		remove: async (k) => {
			files.delete(k);
		},
	});
	const source =
		Promise.withResolvers<ReadableStreamDefaultController<Uint8Array>>();
	const open = () =>
		cache(
			"a",
			async () => permitted,
			async () => {
				calls++;
				return new Response(
					new ReadableStream({
						start(c) {
							source.resolve(c);
						},
					}),
					{ headers: { "content-type": "audio/mpeg" } },
				);
			},
		);
	return {
		open,
		files,
		calls: () => calls,
		source: source.promise,
		withdraw: () => {
			permitted = false;
		},
	};
}
test("plays before EOF, shares concurrent misses and reuses the complete recording", async () => {
	const run = setup();
	const first = await run.open();
	const second = run.open();
	const source = await run.source;
	source.enqueue(frame);
	const reader = first.body!.getReader();
	expect((await reader.read()).value).toEqual(frame);
	expect(run.files.size).toBe(0);
	await reader.cancel();
	source.enqueue(frame);
	source.close();
	expect((await (await second).bytes()).length).toBe(frame.length * 2);
	expect((await (await run.open()).bytes()).length).toBe(frame.length * 2);
	expect(run.calls()).toBe(1);
	run.withdraw();
	await expect(run.open()).rejects.toThrow();
});
test("truncated audio and mid-stream withdrawal never become cache hits", async () => {
	for (const interrupted of [true, false]) {
		const run = setup();
		const response = await run.open();
		const source = await run.source;
		source.enqueue(interrupted ? frame.slice(0, -1) : frame);
		if (!interrupted) run.withdraw();
		source.close();
		await expect(response.bytes()).rejects.toThrow();
		expect(run.files.size).toBe(0);
	}
});

test("withdrawal during upload removes the racing object", async () => {
	const run = setup(true);
	const response = await run.open();
	const source = await run.source;
	source.enqueue(frame);
	source.close();
	await expect(response.bytes()).rejects.toThrow();
	expect(run.files.size).toBe(0);
});
