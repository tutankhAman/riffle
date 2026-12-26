import { expect, test } from "bun:test";
import type { Card } from "@riffle/core/catalog";
import { empty } from "@riffle/core/library";
import { connect, tables } from "@riffle/db";
import { eq, inArray } from "drizzle-orm";
import { createApp } from "../src/app";

test("feed retries preserve membership, scoped continuation and withdrawal checks", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url);
	const origin = "http://localhost:4173";
	const app = createApp(db, origin, crypto.randomUUID() + crypto.randomUUID());
	const initial = {
		requestId: crypto.randomUUID(),
		mode: "mixed",
		locale: "en",
		genres: ["Science and curiosity"],
		likes: [],
		preferred: [],
		avoided: [],
	};
	const sessions: string[] = [];
	let cookie = "";
	function post(body: object, guest = cookie) {
		return app.handle(
			new Request(origin + "/v1/feed", {
				method: "POST",
				headers: { origin, cookie: guest, "content-type": "application/json" },
				body: JSON.stringify(body),
			}),
		);
	}
	async function ok(body: object) {
		const result = await post(body);
		expect(result.status).toBe(200);
		const page = (await result.json()) as {
			session: string;
			cursor: string | null;
			cards: Card[];
		};
		sessions.push(page.session);
		if (!cookie) cookie = result.headers.get("set-cookie")?.split(";")[0] ?? "";
		return page;
	}
	try {
		const first = await ok(initial);
		expect(cookie).toContain("riffle_guest=");
		expect(first.cards).toHaveLength(15);
		for (const card of first.cards) expect(card.setup).toBeTruthy();
		expect(first.cards[0]).not.toHaveProperty("paragraphs");
		expect(await ok(initial)).toEqual(first);
		const next = {
			...initial,
			requestId: crypto.randomUUID(),
			cursor: first.cursor,
			locale: "hi",
			likes: ["pride-and-prejudice"],
		};
		expect((await post(next, "")).status).toBe(409);
		expect(
			(await post({ ...next, mode: "book", edition: "pride-and-prejudice-v1" }))
				.status,
		).toBe(409);
		const [a, b] = await Promise.all([
			ok(next),
			ok({ ...next, requestId: crypto.randomUUID() }),
		]);
		expect(b).toEqual(a);
		expect(a.session).toBe(first.session);
		expect(
			new Set([...first.cards, ...a.cards].map((card) => card.id)).size,
		).toBe(30);
		expect(
			a.cards.filter((c) => c.id.startsWith("pride-and-prejudice-")).length,
		).toBeGreaterThan(4);
		const book = {
			...initial,
			requestId: crypto.randomUUID(),
			mode: "book",
			edition: "pride-and-prejudice-v1",
		};
		const start = await ok(book);
		expect(start.cards.map((c) => c.id)).toEqual(
			Array.from({ length: 15 }, (_, i) => book.edition + "-" + (i + 1)),
		);
		const last = await ok({
			...book,
			cursor: start.cursor,
			requestId: crypto.randomUUID(),
		});
		expect(last.cursor).toBeNull();
		expect(last.cards[14]?.id).toBe(book.edition + "-30");
		const response = await app.handle(
			new Request(origin + "/v1/editions/" + book.edition + "/text"),
		);
		expect(response.status).toBe(200);
		const chapters = (await response.json()) as Card[];
		const copy = (cards: Card[]) =>
			cards.map(({ id, setup, hook, hookHi, reveal, prompt, answer }) => ({
				id,
				setup,
				hook,
				hookHi,
				reveal,
				prompt,
				answer,
			}));
		for (const chapter of chapters) expect(chapter.setup).toBeTruthy();
		expect(copy([...start.cards, ...last.cards])).toEqual(copy(chapters));
		const where = eq(tables.ideas.id, book.edition + "-1");
		await db.update(tables.ideas).set({ published: false }).where(where);
		try {
			expect((await ok(book)).cards).toEqual(start.cards.slice(1));
		} finally {
			await db.update(tables.ideas).set({ published: true }).where(where);
		}
		await db
			.update(tables.feedSessions)
			.set({ expires: new Date(0) })
			.where(eq(tables.feedSessions.id, first.session));
		expect((await post(next)).status).toBe(409);
	} finally {
		if (sessions.length)
			await db
				.delete(tables.feedSessions)
				.where(inArray(tables.feedSessions.id, sessions));
		await db.$client.close();
	}
});

test("a session follows committed preferences and cannot be continued by a guest", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url);
	const origin = "http://localhost:4173";
	const app = createApp(db, origin, crypto.randomUUID() + crypto.randomUUID());
	const email = crypto.randomUUID() + "@example.com";
	function post(path: string, body: object, cookie = "") {
		return app.handle(
			new Request(origin + path, {
				method: "POST",
				headers: { origin, cookie, "content-type": "application/json" },
				body: JSON.stringify(body),
			}),
		);
	}
	try {
		const password = crypto.randomUUID();
		const auth = await post("/api/auth/sign-up/email", {
			email,
			password,
			confirmPassword: password,
			name: "Feed Tester",
		});
		expect(auth.status).toBe(200);
		const cookie = auth.headers.get("set-cookie")?.split(";")[0];
		if (!cookie) throw new Error("Missing auth cookie");
		const userId = (await auth.json()).user.id as string;
		const data = empty();
		data.likes = ["pride-and-prejudice"];
		data.taste.genres = ["Fiction"];
		await db.insert(tables.readers).values({ userId, data });
		const body = {
			requestId: crypto.randomUUID(),
			mode: "mixed",
			locale: "en",
			genres: [],
			likes: ["jane-eyre"],
			preferred: [],
			avoided: ["pride-and-prejudice"],
		};
		const response = await post("/v1/feed", body, cookie);
		expect(response.status).toBe(200);
		const first = (await response.json()) as { cursor: string; cards: Card[] };
		expect(
			first.cards.filter((c) => c.id.startsWith("pride-and-prejudice-")).length,
		).toBeGreaterThan(4);
		const next = {
			...body,
			requestId: crypto.randomUUID(),
			cursor: first.cursor,
		};
		expect((await post("/v1/feed", next)).status).toBe(409);
		data.likes = ["the-prince"];
		await db
			.update(tables.readers)
			.set({ data })
			.where(eq(tables.readers.userId, userId));
		expect(await (await post("/v1/feed", body, cookie)).json()).toEqual(first);
		const later = (await (await post("/v1/feed", next, cookie)).json()) as {
			cards: Card[];
		};
		expect(
			later.cards.filter((c) => c.id.startsWith("the-prince-")).length,
		).toBeGreaterThan(4);
		const [final] = await db
			.select()
			.from(tables.readers)
			.where(eq(tables.readers.userId, userId));
		expect(final?.data.history).toEqual({});
	} finally {
		await db.delete(tables.user).where(eq(tables.user.email, email));
		await db.$client.close();
	}
});
