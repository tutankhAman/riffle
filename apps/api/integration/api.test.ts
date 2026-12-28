import { test, expect, afterAll } from "bun:test";
import { connect } from "@riffle/db";
import { createApp } from "../src/app";
const url = process.env.DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
	throw new Error("Use an isolated _test database");
const db = connect(url);
const origin = "http://localhost:4173";
const app = createApp(db, origin, crypto.randomUUID() + crypto.randomUUID());
afterAll(() => db.$client.close());
async function call(
	path: string,
	cookie = "",
	body?: unknown,
	method = body ? "POST" : "GET",
) {
	return app.handle(
		new Request(origin + path, {
			method,
			headers: { cookie, origin, "content-type": "application/json" },
			...(body ? { body: JSON.stringify(body) } : {}),
		}),
	);
}
async function register() {
	const email = crypto.randomUUID() + "@example.com";
	const password = crypto.randomUUID();
	const result = await call("/api/auth/sign-up/email", "", {
		email,
		name: "Reader",
		password,
		confirmPassword: password,
	});
	expect(result.status).toBe(200);
	const cookie = result.headers.get("set-cookie")?.split(";")[0];
	if (!cookie) throw new Error("Missing session");
	return { cookie, password, email };
}
test("sign-up validates the name and confirmation before creating a user", async () => {
	const path = "/api/auth/sign-up/email";
	const password = crypto.randomUUID();
	const details = {
		email: crypto.randomUUID() + "@example.com",
		password,
		name: "  रिया Roy  ",
		confirmPassword: password,
	};
	for (const fields of [
		{ name: "  " },
		{ name: undefined },
		{ confirmPassword: undefined },
		{ confirmPassword: password + " " },
	]) {
		const result = await call(path, "", { ...details, ...fields });
		expect(result.status).toBe(400);
		expect(result.headers.get("set-cookie")).toBeNull();
	}
	const result = await call(path, "", details);
	expect(result.status).toBe(200);
	const cookie = result.headers.get("set-cookie")?.split(";")[0];
	if (!cookie) throw new Error("Missing session");
	const session = await (await call("/api/auth/get-session", cookie)).json();
	expect(session.user.name).toBe("रिया Roy");
	expect(session.user).not.toHaveProperty("confirmPassword");
	expect(session.user).not.toHaveProperty("password");
});
test("reader returns only permitted aligned paragraphs", async () => {
	const book = await call("/v1/books/ledger");
	expect(book.status).toBe(200);
	expect((await book.json()).chapters).toHaveLength(3);
	const response = await call(
		"/v1/editions/ledger-v1/reader?idea=bell&paragraph=2",
	);
	expect(response.status).toBe(200);
	const result = await response.json();
	expect(result.en[1]).toContain("bell rings twice");
	expect(result.hi.length).toBe(result.en.length);
	for (const pair of [
		"power-v1/reader?idea=david&paragraph=1",
		"ledger-v1/reader?idea=bell&paragraph=70",
		"ledger-v1/reader?idea=tide&paragraph=1",
	]) {
		expect((await call("/v1/editions/" + pair)).status).toBe(404);
	}
});
test("a revoked session is unusable", async () => {
	const { cookie, email } = await register();
	const who = await call("/api/auth/get-session", cookie);
	expect((await who.json()).user.email).toBe(email);
	expect((await call("/api/auth/sign-out", cookie, {})).status).toBe(200);
	expect(await (await call("/api/auth/get-session", cookie)).json()).toBeNull();
});
test("concurrent events deduplicate, reject stale revisions and respect deletion", async () => {
	const { cookie } = await register();
	const other = await register();
	const path = "/v1/me/library";
	const initial = await (await call(path, cookie)).json();
	expect(initial.revision).toBe(0);
	const envelope = { owner: initial.userId, epoch: 0, revision: 0 };
	const at = Date.now();
	const event = {
		at,
		visit: crypto.randomUUID(),
		version: 1,
		idea: "bell",
		edition: "ledger-v1",
		id: crypto.randomUUID(),
		kind: "exposure",
		day: "2026-12-25",
		blocks: [1],
		context: false,
		ms: 750,
	};
	const batch = {
		...envelope,
		events: [
			event,
			{
				...event,
				id: crypto.randomUUID(),
				kind: "position",
				paragraph: 2,
				blocks: undefined,
				context: undefined,
				ms: undefined,
				day: undefined,
			},
			{ kind: "fake" },
		],
	};
	const send = (token: string) => call("/v1/me/events", token, batch);
	expect((await send("")).status).toBe(401);
	expect((await send(other.cookie)).status).toBe(403);
	const responses = await Promise.all([send(cookie), send(cookie)]);
	const results = await Promise.all(responses.map((r) => r.json()));
	expect(results.map((r) => r.accepted.length).sort()).toEqual([0, 2]);
	expect(results[0].invalid).toEqual([2]);
	const state = await (await call(path, cookie)).json();
	expect(state.data.history.ledger.days[event.day]).toBe(750);
	expect(state.positions.ledger.paragraph).toBe(2);
	expect(
		(
			await call("/v1/me/events", cookie, {
				...envelope,
				events: [{ ...event, id: crypto.randomUUID() }],
			})
		).status,
	).toBe(409);
	expect(
		(
			await call(
				"/v1/me/history",
				cookie,
				{ ...envelope, revision: state.revision },
				"DELETE",
			)
		).status,
	).toBe(200);
	expect((await send(cookie)).status).toBe(409);
	expect((await (await call(path, cookie)).json()).data.history).toEqual({});
	expect((await (await call(path, other.cookie)).json()).positions).toEqual({});
});
test("consented merges replay safely and account deletion revokes access", async () => {
	const { cookie, password } = await register();
	const original = await (await call("/v1/me/library", cookie)).json();
	const owner = original.userId;
	const id = crypto.randomUUID();
	const input = {
		owner,
		id,
		revision: 0,
		epoch: 0,
		choice: "guest",
		consent: true,
		guest: {
			...original,
			data: { ...original.data, saved: ["bell"] },
			positions: { ledger: { id: "bell", at: Date.now(), paragraph: 2 } },
		},
	};
	expect(
		(await call("/v1/me/merge", cookie, { ...input, consent: false })).status,
	).toBe(400);
	const first = await call("/v1/me/merge", cookie, input);
	expect(first.status).toBe(200);
	const again = await (await call("/v1/me/merge", cookie, input)).json();
	expect(again.duplicates).toEqual([id]);
	expect(again.revision).toBe(1);
	expect(again.data.saved).toEqual(["bell"]);
	const receipt = await call("/v1/reports", cookie, {
		owner,
		idea: "bell",
		paragraph: 2,
		reason: "Audio mismatch",
	});
	expect(receipt.status).toBe(200);
	expect(
		(await call("/api/auth/delete-user", cookie, { password })).status,
	).toBe(200);
	expect((await call("/v1/me/library", cookie)).status).toBe(401);
	const rows =
		await db.$client`select 1 from readers where user_id=${owner} union all select 1 from reports where user_id=${owner}`;
	expect(rows.length).toBe(0);
});
test("overlapping active intervals count only their union", async () => {
	const { cookie } = await register();
	const { userId: owner } = await (await call("/v1/me/library", cookie)).json();
	const at = Date.now();
	const events = [at - 300, at].map((end) => ({
		at: end,
		visit: crypto.randomUUID(),
		version: 1,
		idea: "bell",
		edition: "ledger-v1",
		id: crypto.randomUUID(),
		kind: "exposure",
		day: "2026-12-25",
		blocks: [1],
		context: false,
		ms: 750,
	}));
	const response = await call("/v1/me/events", cookie, {
		owner,
		epoch: 0,
		revision: 0,
		events,
	});
	expect((await response.json()).data.history.ledger.days["2026-12-25"]).toBe(
		1050,
	);
});
test("authenticated reads propagate renewal cookies", async () => {
	const { cookie } = await register();
	const { userId } = await (await call("/v1/me/library", cookie)).json();
	await db.$client`update sessions set expires_at=now()+interval '1 hour' where user_id=${userId}`;
	const renewed = await call("/v1/me/profile", cookie);
	expect(renewed.status).toBe(200);
	expect(renewed.headers.getSetCookie().length).toBeGreaterThan(0);
});

test("equivalent local days deduplicate across batches and invalid dates are rejected", async () => {
	const { cookie } = await register();
	const { userId: owner } = await (await call("/v1/me/library", cookie)).json();
	const at = Date.UTC(2024, 0, 2, 12);
	function exposure(day: string, end: number) {
		return {
			at: end,
			visit: crypto.randomUUID(),
			version: 1,
			idea: "bell",
			edition: "ledger-v1",
			id: crypto.randomUUID(),
			kind: "exposure",
			day,
			blocks: [1],
			context: false,
			ms: 750,
		};
	}
	const first = await call("/v1/me/events", cookie, {
		owner,
		epoch: 0,
		revision: 0,
		events: [exposure("2024-1-2", at)],
	});
	expect(first.status).toBe(200);
	const replay = exposure("2024-01-02", at + 300);
	const second = await call("/v1/me/events", cookie, {
		owner,
		epoch: 0,
		revision: 1,
		events: [
			replay,
			replay,
			exposure("2024-1-2", at + 500),
			exposure("2024-2-30", at),
		],
	});
	const state = await second.json();
	expect(state.data.history.ledger.days).toEqual({ "2024-1-2": 1250 });
	expect(state.invalid).toEqual([3]);
	expect(state.duplicates).toEqual([replay.id]);
});

test("listen and preview signals stay private, deduplicate and erase without reading credit", async () => {
	const { cookie, password } = await register();
	try {
		const library = async () => (await call("/v1/me/library", cookie)).json();
		const { userId } = await library();
		const envelope = { owner: userId, epoch: 0, revision: 0 };
		const at = Date.now() - 100;
		const signal = (kind: "listen" | "complete", time = at) => ({
			at: time,
			kind,
			idea: "bell",
			edition: "ledger-v1",
			version: 1,
			id: crypto.randomUUID(),
			visit: crypto.randomUUID(),
		});
		const batch = await call("/v1/me/events", cookie, {
			...envelope,
			events: [
				signal("listen"),
				signal("complete"),
				signal("listen", at + 20),
				signal("complete", at - 20),
				{ ...signal("listen"), audio: "private" },
				{ ...signal("complete"), edition: "power-v1" },
			],
		});
		expect(batch.status).toBe(200);
		expect((await batch.json()).invalid).toEqual([4, 5]);
		const saved = await library();
		expect(saved.data.history.ledger).toMatchObject({
			listened: { bell: at },
			previews: { bell: at - 20 },
			finished: {},
			seen: [],
			days: {},
			completed: null,
		});
		const profile = await (await call("/v1/me/profile", cookie)).json();
		expect(profile).toMatchObject({ ms: 0, streak: 0, dna: [] });
		expect(profile).not.toHaveProperty("history");
		saved.data.history.ledger.listened.tide = at;
		const merge = await call("/v1/me/merge", cookie, {
			...envelope,
			revision: saved.revision,
			id: crypto.randomUUID(),
			consent: true,
			choice: "guest",
			guest: saved,
		});
		expect(merge.status).toBe(400);
		const remove = await call(
			"/v1/me/history",
			cookie,
			{ ...envelope, revision: saved.revision, book: "ledger" },
			"DELETE",
		);
		expect(remove.status).toBe(200);
		expect((await library()).data.history).toEqual({});
	} finally {
		await call("/api/auth/delete-user", cookie, { password });
	}
});

test("two accounts cannot see, approve, narrate or delete one another’s imports", async () => {
	const { tables } = await import("@riffle/db");
	const { processBook } = await import("../src/imports");
	const { privateSpeech } = await import("../src/privateSpeech");
	const a = await register(),
		b = await register();
	const userId = (await (await call("/v1/me/library", a.cookie)).json()).userId;
	const path = "/v1/me/imports/";
	const id = crypto.randomUUID();
	const job = {
		userId,
		id,
		title: "Example",
		format: "txt",
		original: "YWJj",
		digest: "abc",
		updated: new Date(),
		stage: "processing",
	};
	try {
		await db.insert(tables.imports).values(job);
		expect((await call(path + "shelf")).status).toBe(401);
		expect(
			(await (await call(path + "shelf", b.cookie)).json()).items,
		).toHaveLength(0);
		await processBook(db, job, async () => [
			{ text: "Review this.", chapter: "Page 1", page: 1, ocr: true },
		]);
		expect((await call(path + id, b.cookie)).status).toBe(404);
		expect((await call(path + id + "/approve", b.cookie, ["bad"])).status).toBe(
			404,
		);
		expect((await call(path + id + "/audio", b.cookie, {})).status).toBe(404);
		await call(path + id, b.cookie, undefined, "DELETE");
		expect((await (await call(path + id, a.cookie)).json()).stage).toBe(
			"review",
		);
		const frames = new Uint8Array(144 * 6);
		for (let i = 0; i < frames.length; i += 144)
			frames.set([255, 243, 100, 196], i);
		let calls = 0;
		const locales: string[] = [];
		const play = privateSpeech(
			db,
			async (clip) => {
				locales.push(clip.locale);
				if (clip.locale === "od") expect(clip.text).toBe("ଓଡ଼ିଆ");
				calls++;
				return new Response(frames, {
					headers: { "Content-Type": "audio/mpeg" },
				});
			},
			async () => ({ text: "ଓଡ଼ିଆ" }),
		);
		const listen = (user: string, locale = "en") =>
			play(
				user,
				id,
				new URLSearchParams(),
				new Request(origin, {
					headers: {
						"x-narration-consent": "sarvam",
						"x-narration-language": locale,
					},
				}),
			);
		expect((await listen(userId)).status).toBe(404);
		expect(
			(await call(path + id + "/approve", a.cookie, ["Reviewed text."])).status,
		).toBe(200);
		const details = {
			title: "Garden",
			author: "",
			genre: "general",
			language: "en",
			cover: "",
			color: "#4d4632",
			isbn: "",
		};
		expect((await call(path + id + "/details", b.cookie, details)).status).toBe(
			404,
		);
		expect((await call(path + id + "/details", a.cookie, details)).status).toBe(
			200,
		);
		expect(await (await call(path + id + "/ideas", a.cookie)).json()).toEqual(
			[],
		);
		const readTranslation = (owner: string, consent: string) =>
			play(
				owner,
				id,
				new URLSearchParams("part=translation&block=0"),
				new Request(origin, {
					headers: { [consent]: "sarvam", "x-narration-language": "od" },
				}),
			);
		expect((await readTranslation(userId, "x-narration-consent")).status).toBe(
			404,
		);
		expect(
			(await readTranslation(crypto.randomUUID(), "x-translation-consent"))
				.status,
		).toBe(404);
		expect(
			await (await readTranslation(userId, "x-translation-consent")).json(),
		).toEqual({ text: "ଓଡ଼ିଆ" });
		expect(calls).toBe(0);
		const { consumeCards } = await import("../src/privateCards");
		const generation = crypto.randomUUID();
		const cards = {
			target: 5,
			status: "working",
			ideas: [],
			synopsis: "",
			cost: 0,
		};
		await db.$client`update private_books set generation=${generation},cards=${JSON.stringify(cards)}::text::jsonb where id=${id}`;
		const run: typeof import("@riffle/ai/analysis").analyze = async (
			options,
		) => ({
			usage: { input: 5, output: 10 },
			ideas: options.blocks.map((quote, block) => ({
				block,
				quote,
				hook: "What " + block + "?",
				hookHi: "क्या?",
				topic: "Garden",
				prompt: "Who?",
				answer: "Reader",
				reveal: "Reviewed.",
			})),
			overview: { synopsis: "Reviewed.", author: "", genre: "fiction" },
		});
		await consumeCards(db, id, generation, async () => {
			throw Error("interrupted");
		});
		const shelf = async () =>
			(await (await call(path + "shelf", a.cookie)).json()).items[0];
		expect((await shelf()).cardInfo.status).toBe("failed");
		await db.$client`update private_books set generation=${generation},cards=${JSON.stringify(cards)}::text::jsonb where id=${id}`;
		expect(await consumeCards(db, id, generation, run)).toBe(false);
		expect((await shelf()).cardInfo).toMatchObject({
			count: 5,
			status: "ready",
			cost: 360,
		});
		expect((await call(path + id + "/ideas", b.cookie)).status).toBe(404);
		expect(
			await (await call(path + id + "/ideas", a.cookie)).json(),
		).toHaveLength(5);
		expect((await listen("someone")).status).toBe(404);
		for (let i = 0; i < 2; i++) {
			const response = await listen(userId);
			expect(response.status).toBe(200);
			expect(response.headers.get("X-Speech-Text")).toBe("Reviewed%20text.");
			expect((await response.bytes()).length).toBe(frames.length);
		}
		expect(calls).toBe(1);
		expect((await listen(userId, "or")).status).toBe(400);
		const odia = await listen(userId, "od");
		expect(odia.status).toBe(200);
		expect(decodeURIComponent(odia.headers.get("X-Translation")!)).toBe("ଓଡ଼ିଆ");
		expect(odia.headers.get("X-Speech-Text")).toBe("Reviewed%20text.");
		await odia.bytes();
		expect(locales).toEqual(["en", "od"]);
		const reel = privateSpeech(db, async (clip) => {
			expect(clip.reelGenre).toBe("fiction");
			return new Response(frames, {
				headers: { "Content-Type": "audio/mpeg" },
			});
		});
		const hook = await reel(
			userId,
			id,
			new URLSearchParams("part=hook&number=0"),
			new Request(origin, { headers: { "x-narration-consent": "sarvam" } }),
		);
		expect(await hook.bytes()).toEqual(frames);
		const narrators: string[] = [];
		const book = privateSpeech(db, async (clip) => {
			narrators.push(clip.readerVoice ?? "default");
			return new Response(frames, {
				headers: { "Content-Type": "audio/mpeg" },
			});
		});
		for (const voice of ["neha", "shubh", "neha"]) {
			const audio = await book(
				userId,
				id,
				new URLSearchParams({ part: "book", voice }),
				new Request(origin, { headers: { "x-narration-consent": "sarvam" } }),
			);
			expect(await audio.bytes()).toEqual(frames);
		}
		expect(narrators).toEqual(["neha", "shubh"]);
		await call(path + id, a.cookie, undefined, "DELETE");
		expect((await listen(userId)).status).toBe(404);
		expect(
			await db.$client`select 1 from private_recordings where book=${id}`,
		).toHaveLength(0);
		await db.insert(tables.imports).values(job);
		await processBook(db, job, async () => {
			await call(path + id, a.cookie, undefined, "DELETE");
			return [{ chapter: "Opening", text: "Late", page: null }];
		});
		expect((await call(path + id, a.cookie)).status).toBe(404);
		await db.insert(tables.imports).values({ ...job, updated: new Date(0) });
		expect(
			(await (await call(path + "shelf", a.cookie)).json()).items[0].stage,
		).toBe("failed");
	} finally {
		for (const client of [a, b])
			await call("/api/auth/delete-user", client.cookie, {
				password: client.password,
			});
	}
	expect(
		await db.$client`select 1 from private_books where id=${id}`,
	).toHaveLength(0);
});

test("photos are private, normalized, replaceable, removable and tied to account deletion", async () => {
	const { encode } = await import("jpeg-js");
	const { LocalStore } = await import("@riffle/infrastructure");
	const a = await register(),
		b = await register();
	const path = "/v1/me/photo";
	const owner = (await (await call("/v1/me/library", a.cookie)).json()).userId;
	const put = (body: Uint8Array, cookie = a.cookie, type = "image/jpeg") =>
		app.handle(
			new Request(origin + path, {
				method: "PUT",
				headers: {
					cookie,
					origin,
					"x-riffle-owner": owner,
					"Content-Type": type,
					"Content-Length": String(body.byteLength),
				},
				body: new Uint8Array(body),
			}),
		);
	const photo = (size: number, color: number) =>
		encode({
			width: size,
			height: size,
			data: new Uint8Array(size * size * 4).fill(color),
		}).data;
	const image = photo(384, 110);
	try {
		expect((await put(image, "")).status).toBe(401);
		expect((await put(image, b.cookie)).status).toBe(403);
		expect((await put(image, a.cookie, "image/svg+xml")).status).toBe(415);
		expect((await put(new Uint8Array(262145))).status).toBe(413);
		expect((await put(new Uint8Array(20))).status).toBe(400);
		expect((await put(photo(64, 120))).status).toBe(400);
		expect(
			(
				await call("/api/auth/update-user", a.cookie, {
					image: "https://example.com/x",
				})
			).status,
		).toBe(400);
		const first = (
			await (await put(Buffer.concat([image, Buffer.from("secret")]))).json()
		).image;
		expect(first).toStartWith(path + "?v=");
		expect((await call(first, b.cookie)).status).toBe(404);
		expect((await call(first)).status).toBe(401);
		expect((await call(first + "&path=me%2Fphoto", a.cookie)).status).toBe(200);
		expect((await call(first + "&v=other", a.cookie)).status).toBe(404);
		expect((await call(path, a.cookie)).status).toBe(404);
		const download = await call(first, a.cookie);
		expect(download.status).toBe(200);
		expect(download.headers.get("content-type")).toBe("image/jpeg");
		expect(Buffer.from(await download.bytes()).includes("secret")).toBe(false);
		const second = (await (await put(photo(384, 230))).json()).image;
		expect(second).not.toBe(first);
		expect((await call(first, a.cookie)).status).toBe(404);
		expect(
			(await (await call("/api/auth/get-session", a.cookie)).json()).user.image,
		).toBe(second);
		const removed = await app.handle(
			new Request(origin + path, {
				method: "DELETE",
				headers: { cookie: a.cookie, origin, "x-riffle-owner": owner },
			}),
		);
		expect(removed.ok).toBe(true);
		expect((await call(second, a.cookie)).status).toBe(404);
		expect((await put(image)).ok).toBe(true);
	} finally {
		for (const client of [a, b])
			await call("/api/auth/delete-user", client.cookie, {
				password: client.password,
			});
	}
	expect(
		await new LocalStore(".riffle/profiles").get(owner + "/avatar.jpg"),
	).toBeNull();
});

test("a failed photo replacement or removal restores the committed image", async () => {
	const { profilePhotos } = await import("../src/photos");
	const { encode } = await import("jpeg-js");
	const client = await register();
	const id = (await (await call("/v1/me/library", client.cookie)).json())
		.userId;
	let value: Uint8Array | null = null;
	let interrupt = false;
	function write(next: Uint8Array | null) {
		value = next;
		if (interrupt) {
			interrupt = false;
			throw Error("lost acknowledgement");
		}
	}
	const storage = profilePhotos(db, {
		get: async () => value,
		put: async (_, bytes) => write(bytes),
		remove: async () => write(null),
	});
	const upload = (color: number) =>
		storage.handle(
			id,
			new Request(origin + "/v1/me/photo", {
				method: "PUT",
				headers: { "content-type": "image/jpeg", "x-riffle-owner": id },
				body: new Uint8Array(
					encode({
						width: 384,
						height: 384,
						data: new Uint8Array(384 * 384 * 4).fill(color),
					}).data,
				),
			}),
		);
	try {
		interrupt = true;
		await expect(upload(100)).rejects.toThrow("lost acknowledgement");
		expect(value).toBeNull();
		const { image } = await (await upload(100)).json();
		const previous = value;
		interrupt = true;
		await expect(upload(220)).rejects.toThrow("lost acknowledgement");
		expect(value).toEqual(previous);
		interrupt = true;
		await expect(storage.remove(id)).rejects.toThrow("lost acknowledgement");
		expect(value).toEqual(previous);
		expect((await storage.handle(id, new Request(origin + image))).status).toBe(
			200,
		);
		await storage.remove(id);
	} finally {
		await call("/api/auth/delete-user", client.cookie, {
			password: client.password,
		});
	}
});

test("transcription requires an authenticated same-origin request and stays off locally", async () => {
	const { cookie, password } = await register();
	const post = (session: string, sender = origin, size = 400000) =>
		app.handle(
			new Request(origin + "/v1/recall/transcribe", {
				method: "POST",
				headers: {
					cookie: session,
					origin: sender,
					"content-type": "audio/webm",
					"content-length": String(size),
				},
				body: new Uint8Array(size),
			}),
		);
	try {
		expect((await post("")).status).toBe(401);
		expect((await post(cookie, "https://other.example")).status).toBe(403);
		expect((await post(cookie, origin, 1024 * 1024 + 1)).status).toBe(413);
		expect((await post(cookie)).status).toBe(503);
	} finally {
		await call("/api/auth/delete-user", cookie, { password });
	}
});
