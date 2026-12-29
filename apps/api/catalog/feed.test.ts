import { sql } from "drizzle-orm";
import { compactPages } from "../src/feed";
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
		// Simulate a web rollout before the additive revision migration.
		await db.execute(
			sql`alter table catalog_revision rename to pending_revision`,
		);
		try {
			const legacy = connect(url);
			try {
				const reader = createApp(
					legacy,
					origin,
					crypto.randomUUID() + crypto.randomUUID(),
				);
				const directory = () =>
					reader.handle(new Request(origin + "/v1/directory"));
				const a = await directory();
				const b = await directory();
				expect(a.status).toBe(200);
				expect(b.status).toBe(200);
				expect(a.headers.get("etag")).not.toBe(b.headers.get("etag"));
				const response = await reader.handle(
					new Request(origin + "/v1/feed", {
						method: "POST",
						headers: { origin, "content-type": "application/json" },
						body: JSON.stringify({
							...initial,
							requestId: crypto.randomUUID(),
						}),
					}),
				);
				expect(response.status).toBe(200);
				sessions.push((await response.json()).session);
			} finally {
				await legacy.$client.close();
			}
		} finally {
			await db.execute(
				sql`alter table pending_revision rename to catalog_revision`,
			);
		}
		const first = await ok(initial);
		expect(cookie).toContain("riffle_guest=");
		expect(first.cards).toHaveLength(15);
		for (const card of first.cards) expect(card.setup).toBeTruthy();
		expect(first.cards[0]).not.toHaveProperty("paragraphs");
		expect(await ok(initial)).toEqual(first);
		const catalog = await app.handle(new Request(origin + "/v1/directory"));
		const version = catalog.headers.get("x-catalog-revision");
		const groups: { items: { id: string }[] }[] = await catalog.json();
		const ids = groups
			.flatMap((group) => group.items.map((item) => item.id))
			.sort();
		const positions = first.cards.map((card) => ids.indexOf(card.id));
		const covered = await ok({
			...initial,
			requestId: crypto.randomUUID(),
			coverage: { version, positions },
		});
		expect(
			covered.cards.every((card) => !positions.includes(ids.indexOf(card.id))),
		).toBe(true);
		expect(
			(
				await post({
					...initial,
					requestId: crypto.randomUUID(),
					coverage: { version, positions: [1, 1] },
				})
			).status,
		).toBe(400);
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

test("mixed discovery reaches every published card across variable-length editions", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url);
	const origin = "http://localhost:4173";
	const app = createApp(db, origin, crypto.randomUUID() + crypto.randomUUID());
	let session = "";
	try {
		const directory = await app.handle(new Request(origin + "/v1/directory"));
		const groups = (await directory.json()) as { items: { id: string }[] }[];
		const remaining = new Set(groups.flatMap((g) => g.items.map((c) => c.id)));
		let cookie = "";
		let cursor: string | undefined;
		do {
			const response = await app.handle(
				new Request(origin + "/v1/feed", {
					method: "POST",
					headers: { origin, cookie, "content-type": "application/json" },
					body: JSON.stringify({
						mode: "mixed",
						requestId: crypto.randomUUID(),
						locale: "en",
						genres: [],
						likes: [],
						preferred: [],
						avoided: [],
						cursor,
					}),
				}),
			);
			expect(response.status).toBe(200);
			const page = (await response.json()) as {
				session: string;
				cards: Card[];
				cursor?: string;
			};
			if (!session) {
				session = page.session;
				cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
			}
			expect(page.cards.length).toBeGreaterThan(0);
			for (const card of page.cards)
				expect(remaining.delete(card.id)).toBe(true);
			cursor = page.cursor;
		} while (cursor);
		expect(remaining.size).toBe(0);
	} finally {
		if (session)
			await db
				.delete(tables.feedSessions)
				.where(eq(tables.feedSessions.id, session));
		await db.$client.close();
	}
}, 30000);

test("a GET fallback for the integrated site cannot shadow guest session checks", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url);
	try {
		const origin = "http://localhost:4173";
		const app = createApp(
			db,
			origin,
			crypto.randomUUID() + crypto.randomUUID(),
		).get("/*", ({ status }) => status(404, { error: "missing" }));
		const response = await app.handle(
			new Request(origin + "/api/auth/get-session"),
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toBeNull();
	} finally {
		await db.$client.close();
	}
});

test("checkpointing preserves coverage, ordering and the earliest retained cursor", () => {
	const pages = Array.from({ length: 98 }, (_, i) => ({
		request: String(i),
		next: "cursor" + i,
		ids: ["a" + i, "b" + i],
	}));
	const result = compactPages(pages.slice(0, 96), pages[96]!);
	expect(result).toHaveLength(50);
	expect(result[0]?.request).toBe("");
	expect(result[0]?.next).toBe(pages[47]?.next);
	expect(result.slice(1)).toEqual(pages.slice(48, 97));
	expect(result.flatMap((p) => p.ids)).toEqual(
		pages.slice(0, 97).flatMap((p) => p.ids),
	);
});
