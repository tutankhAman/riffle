import { expect, test } from "bun:test";
import { connect, tables } from "@riffle/db";
import { eq } from "drizzle-orm";
import { audioRoutes } from "../src/audio";

test("only approved hooks and book segments stream, coalesce and survive cache-only restarts", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url);
	const origin = "http://127.0.0.1:4175";
	const idea = "the-prince-v1-2";
	const path = origin + "/v1/audio/" + idea;
	const files = new Map<string, Uint8Array>();
	const store = {
		get: async (k: string) => files.get(k) ?? null,
		put: async (k: string, b: Uint8Array) => {
			files.set(k, b);
		},
		remove: async (k: string) => {
			files.delete(k);
		},
	};
	const bytes = new Uint8Array(144 * 6);
	for (let i = 0; i < bytes.length; i += 144)
		bytes.set([255, 243, 100, 196], i);
	let calls = 0;
	const generate = async () => {
		calls++;
		return new Response(bytes, { headers: { "content-type": "audio/mpeg" } });
	};
	const dev = audioRoutes(db, origin, store, true, generate);
	const guest = audioRoutes(
		db,
		origin,
		store,
		true,
		generate,
		undefined,
		async () => false,
	);
	const disabled = async () => {
		throw Error("Disabled");
	};
	const prod = audioRoutes(db, origin, store, false, disabled);
	const request = (suffix = "/hi", method = "POST", sender = origin) =>
		new Request(path + suffix, { method, headers: { origin: sender } });
	const filter = eq(tables.ideas.id, idea);
	try {
		expect((await dev.handle(request("/hi", "GET"))).status).toBe(404);
		expect(
			(await dev.handle(request("/hi", "POST", "https://example.org"))).status,
		).toBe(403);
		expect((await dev.handle(request("/hi?part=book"))).status).toBe(400);
		expect((await dev.handle(request("/en?part=book&block=-1"))).status).toBe(
			422,
		);
		expect(
			(await dev.handle(request("/en?part=book&block=900000"))).status,
		).toBe(404);
		expect(calls).toBe(0);
		expect((await guest.handle(request("/en?part=book"))).status).toBe(401);
		expect(
			(await guest.handle(request("/hi?part=translation&block=0"))).status,
		).toBe(401);
		expect((await guest.handle(request("/hi?part=card"))).status).toBe(200);
		const results = await Promise.all([
			guest.handle(request()),
			guest.handle(request()),
		]);
		for (const response of results) {
			expect(response.status).toBe(200);
			expect(await response.bytes()).toEqual(bytes);
		}
		expect(calls).toBe(1);
		const cached = await dev.handle(request("/hi", "GET"));
		expect(cached.headers.get("content-type")).toBe("audio/mpeg");
		expect(await cached.bytes()).toEqual(bytes);
		expect((await prod.handle(request("/hi", "GET"))).status).toBe(404);
		expect((await prod.handle(request())).status).toBe(503);
		const book = "/en?part=book&block=0&segment=0";
		const audio = await dev.handle(request(book));
		expect(
			decodeURIComponent(audio.headers.get("x-speech-text")!),
		).toBeTruthy();
		expect(audio.headers.get("x-speech-offset")).toBe("0");
		expect(audio.headers.get("x-block")).toBe("0");
		expect(audio.headers.get("x-segment")).toBe("0");
		expect(audio.headers.get("x-next-block")).not.toBeNull();
		expect(await audio.bytes()).toEqual(bytes);
		expect(calls).toBe(2);
		const reopened = audioRoutes(db, origin, store, true, disabled);
		expect(await (await reopened.handle(request(book))).bytes()).toEqual(bytes);
		const voices: string[] = [];
		const reader = audioRoutes(db, origin, store, false, async (clip) => {
			voices.push(clip.readerVoice ?? "default");
			return new Response(bytes, { headers: { "content-type": "audio/mpeg" } });
		});
		for (const invalid of [
			"/en?voice=neha",
			book + "&voice=unknown",
			book + "&voice=constructor",
		])
			expect((await reader.handle(request(invalid))).status).toBe(400);
		for (const id of ["neha", "neha", "varun", "neha"]) {
			const demo = await reader.handle(
				new Request(origin + "/v1/voice-demos/en/" + id),
			);
			expect(demo.headers.get("content-type")).toBe("audio/mpeg");
			expect((await demo.bytes()).length).toBeGreaterThan(1000);
			expect(
				await (await reader.handle(request(book + "&voice=" + id))).bytes(),
			).toEqual(bytes);
		}
		expect(voices).toEqual(["neha", "varun"]);
		const spoken: string[] = [];
		const translated = audioRoutes(
			db,
			origin,
			store,
			false,
			async (clip) => {
				spoken.push(clip.locale + " " + clip.text);
				return new Response(bytes, {
					headers: { "content-type": "audio/mpeg" },
				});
			},
			async (_db, _owner, fields) =>
				Object.fromEntries(Object.keys(fields).map((k) => [k, "தமிழ்"])),
		);
		const card = await translated.handle(request("/ta?part=card"));
		expect((await card.json()).hook).toBe("தமிழ்");
		const paragraph = "/ta?part=translation&block=0&segment=0";
		expect(await (await translated.handle(request(paragraph))).json()).toEqual({
			text: "தமிழ்",
		});
		expect(
			(await translated.handle(request("/ta?part=translation"))).status,
		).toBe(400);
		expect(
			await (await translated.handle(request(paragraph + "&heading=1"))).json(),
		).toEqual({ text: "தமிழ்" });
		expect(spoken).toHaveLength(0);
		const tamil = await translated.handle(
			request("/ta?part=book&block=0&segment=0"),
		);
		expect(tamil.status).toBe(200);
		expect(decodeURIComponent(tamil.headers.get("X-Translation")!)).toBe(
			"தமிழ்",
		);
		expect(tamil.headers.get("X-Speech-Text")).toBe(
			audio.headers.get("X-Speech-Text"),
		);
		await tamil.bytes();
		await (
			await translated.handle(request("/ta?part=book&block=0&segment=0"))
		).bytes();
		expect(spoken).toEqual(["ta தமிழ்"]);
		expect((await translated.handle(request("/zz"))).status).toBe(400);
		await db.update(tables.ideas).set({ published: false }).where(filter);
		expect((await dev.handle(request("/hi", "GET"))).status).toBe(404);
		expect((await dev.handle(request(book))).status).toBe(404);
		expect((await translated.handle(request(paragraph))).status).toBe(404);
		expect((await translated.handle(request("/ta?part=card"))).status).toBe(
			404,
		);
	} finally {
		await db.update(tables.ideas).set({ published: true }).where(filter);
		await db.$client.close();
	}
});
