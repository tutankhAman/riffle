import { expect, test } from "bun:test";
import { connect, tables } from "@riffle/db";
import { eq } from "drizzle-orm";
import { resolveClip } from "@riffle/media/jobs";
import { claim, finish } from "@riffle/db/jobs";
import { audioRoutes } from "../src/audio";
test("audio requires explicit play, coalesces, rechecks rights and isolates development files", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url);
	const origin = "http://127.0.0.1:4175";
	const idea = "the-blue-kitchen-v1-2";
	const path = origin + "/v1/audio/" + idea + "/hi";
	const { id, key } = await resolveClip(db, idea, "hi");
	const bytes = new Uint8Array([5, 6, 7]);
	let reads = 0;
	const store = {
		get: async (k: string) => {
			reads++;
			return k === key ? bytes : null;
		},
		put: async () => {},
		remove: async () => {},
	};
	const dev = audioRoutes(db, origin, store, true);
	const prod = audioRoutes(db, origin, store, false);
	const request = (method = "GET", sender = origin) =>
		new Request(path, { method, headers: { origin: sender } });
	const filter = eq(tables.ideas.id, idea);
	try {
		expect((await dev.handle(request())).status).toBe(404);
		expect(reads).toBe(0);
		expect(
			(await dev.handle(request("POST", "https://example.org"))).status,
		).toBe(403);
		expect((await prod.handle(request("POST"))).status).toBe(503);
		expect(await claim(db, id)).toBeUndefined();
		const attempts = await Promise.all([
			dev.handle(request("POST")),
			dev.handle(request("POST")),
		]);
		expect(attempts.map((r) => r.status)).toEqual([202, 202]);
		const job = await claim(db, id);
		if (!job) throw Error("expected pending narration");
		expect(await claim(db, id)).toBeUndefined();
		expect(await finish(db, job, { output: key })).toBe(true);
		expect((await dev.handle(request("POST"))).status).toBe(200);
		const audio = await dev.handle(request());
		expect(audio.headers.get("content-type")).toBe("audio/mpeg");
		expect(await audio.bytes()).toEqual(bytes);
		expect((await prod.handle(request())).status).toBe(404);
		await db.update(tables.ideas).set({ published: false }).where(filter);
		expect((await dev.handle(request())).status).toBe(404);
	} finally {
		await db.update(tables.ideas).set({ published: true }).where(filter);
		await db.delete(tables.outbox).where(eq(tables.outbox.id, id));
		await db.delete(tables.jobs).where(eq(tables.jobs.id, id));
		await db.$client.close();
	}
});
