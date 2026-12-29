import { picoSource } from "../src/pico";
import { directory } from "../src/directory";
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { connect, tables } from "@riffle/db";
import { empty, dayKey } from "@riffle/core/library";
import { eq, inArray } from "drizzle-orm";
import { createApp } from "../src/app";
import comparisons from "../src/comparisons.json" with { type: "json" };

const url = process.env.DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
	throw Error("Use an isolated _test database");
const db = connect(url);
const origin = "http://localhost:4173";
const secret = crypto.randomUUID();
const ids: string[] = [];
const previous = {
	key: process.env.RIFFLE_COWORK_SECRET,
	limit: process.env.RIFFLE_READING_LIMIT_INR,
};
let app: ReturnType<typeof createApp>;
beforeAll(() => {
	delete process.env.RIFFLE_COWORK_SECRET;
	process.env.RIFFLE_READING_LIMIT_INR = "0";
	app = createApp(db, origin, crypto.randomUUID() + crypto.randomUUID());
});
afterEach(async () => {
	delete process.env.RIFFLE_COWORK_SECRET;
	if (ids.length)
		await db.delete(tables.user).where(inArray(tables.user.id, ids.splice(0)));
});
afterAll(async () => {
	if (previous.key === undefined) delete process.env.RIFFLE_COWORK_SECRET;
	else process.env.RIFFLE_COWORK_SECRET = previous.key;
	if (previous.limit === undefined) delete process.env.RIFFLE_READING_LIMIT_INR;
	else process.env.RIFFLE_READING_LIMIT_INR = previous.limit;
	await db.$client.close();
});
const idea = "pride-and-prejudice-v1-1";
const book = "pride-and-prejudice";
type Headers = Record<string, string>;
function call(path: string, body?: object, headers: Headers = {}) {
	return app.handle(
		new Request(origin + path, {
			headers: { origin, "content-type": "application/json", ...headers },
			...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
		}),
	);
}
async function reader() {
	const password = crypto.randomUUID();
	const registered = await call("/api/auth/sign-up/email", {
		email: crypto.randomUUID() + "@example.com",
		name: "Reader",
		password,
		confirmPassword: password,
	});
	expect(registered.status).toBe(200);
	const cookie = registered.headers.get("set-cookie")?.split(";")[0];
	if (!cookie) throw Error("Missing session");
	const userId = (await registered.json()).user.id as string;
	ids.push(userId);
	const now = Date.now() - 60000;
	const data = empty();
	data.history[book] = {
		at: now,
		readAt: now,
		last: idea,
		skips: 0,
		seen: [idea + ":1"],
		finished: { [idea]: now },
		days: { [dayKey(new Date())]: 185000 },
		attempts: {},
		completed: null,
	};
	await db.insert(tables.readers).values({ userId, data });
	return { userId, headers: { cookie, "x-reader": userId } };
}
const week = "/v1/me/week";
const claim = "/v1/cowork/week";
const auth = { authorization: "Bearer " + secret };
const enable = { enabled: true, offsetMinutes: new Date().getTimezoneOffset() };

test("public comparisons resolve a published range in all ten languages without access to a paid service", async () => {
	const sample = comparisons[0]!;
	const path = "/v1/reading/compare";
	const body = {
		idea,
		edition: sample.edition,
		block: 0,
		start: 0,
		end: sample.source.length,
		target: "hi",
	};
	for (const [target, text] of Object.entries(sample.translations)) {
		const response = await call(path, { ...body, target });
		expect(response.status).toBe(200);
		const result = await response.json();
		expect(result).toMatchObject({ reviewed: true, text });
		expect(result.recording).toMatch(
			new RegExp("^" + target + "-[0-9a-f]{16}\\.mp3$"),
		);
	}
	expect(Object.keys(sample.translations)).toHaveLength(10);
	expect(
		(await call(path, body, { origin: "https://elsewhere.example" })).status,
	).toBe(403);
	expect((await call(path, { ...body, idea: "unknown" })).status).toBe(404);
	expect((await call(path, { ...body, start: 6, end: 4 })).status).toBe(400);
	expect((await call(path, { ...body, target: "en" })).status).toBe(400);
	expect((await call(path, { ...body, target: "zh" })).status).toBe(400);
	expect((await call(path, { ...body, end: 3 })).status).toBe(503);
});

test("a private passage requires its owner, fresh consent and a ready import", async () => {
	const a = await reader(),
		b = await reader();
	const edition = crypto.randomUUID();
	const text = "An unpublished family story";
	const path = "/v1/reading/compare";
	const body = {
		edition,
		idea: edition,
		block: 0,
		start: 0,
		end: text.length,
		target: "hi",
	};
	const consent = { "x-translation-consent": "sarvam" };
	await db.insert(tables.imports).values({
		id: edition,
		userId: a.userId,
		title: "Private",
		digest: crypto.randomUUID(),
		original: "test",
		format: "txt",
		stage: "ready",
		blocks: [{ text }],
	});
	const query = {
		edition,
		idea: edition,
		block: 0,
		question: "Explain",
		selection: "",
		privateBook: true,
	};
	expect(await picoSource(db, query, b.userId)).toBeUndefined();
	expect((await picoSource(db, query, a.userId))?.rows[0]?.text).toBe(text);
	for (const [headers, status] of [
		[{}, 404],
		[a.headers, 403],
		[{ ...b.headers, ...consent }, 404],
		[{ ...b.headers, ...consent, "x-reader": a.userId }, 403],
		[{ ...a.headers, ...consent }, 503],
	] as const) {
		const result = await call(path, body, headers);
		expect(result.status).toBe(status);
		expect(result.headers.get("cache-control")).toBe("no-store");
		expect(await result.text()).not.toContain(text);
	}
	await db
		.update(tables.imports)
		.set({ stage: "removed" })
		.where(eq(tables.imports.id, edition));
	expect((await call(path, body, { ...a.headers, ...consent })).status).toBe(
		404,
	);
	expect(
		await db
			.select()
			.from(tables.translations)
			.where(eq(tables.translations.book, edition)),
	).toHaveLength(0);
});

test("voice and note endpoints enforce origin, session and owner before disabled services", async () => {
	const a = await reader();
	const features = await call("/v1/reading/features");
	expect(await features.json()).toEqual({
		conversation: false,
		speech: false,
		dictate: false,
	});
	for (const [path, body] of [
		["/v1/recall/conversation", { idea, language: "en" }],
		["/v1/notes/dictate", {}],
	] as const) {
		expect((await call(path, body)).status).toBe(401);
		expect(
			(
				await call(path, body, {
					...a.headers,
					origin: "https://elsewhere.example",
				})
			).status,
		).toBe(403);
		expect(
			(await call(path, body, { ...a.headers, "x-reader": "other" })).status,
		).toBe(403);
		expect((await call(path, body, a.headers)).status).toBe(503);
	}
});
type Option = {
	id: string;
	kind: string;
	daysSince: number;
	reasons: string[];
};
type Job = {
	job: string;
	options: Option[];
	days: number;
	minutes: number;
	expires: string;
};
async function take(): Promise<Job> {
	const r = await call(claim, {}, auth);
	expect(r.status).toBe(200);
	const value = await r.json();
	expect(value.job).toBeString();
	return value;
}
function reply(
	job: Job,
	candidate = job.options[0]!,
	reason = candidate.reasons[0],
) {
	return call(claim + "/" + job.job, { id: candidate.id, reason }, auth);
}
test("weekly suggestions default on, disclose only aggregates, and reject mismatched and replayed results", async () => {
	const a = await reader(),
		b = await reader();
	expect((await call(claim, {}, auth)).status).toBe(404);
	expect((await call(week, enable)).status).toBe(401);
	expect(
		(await call(week, enable, { ...b.headers, "x-reader": a.userId })).status,
	).toBe(403);
	expect((await (await call(week, enable, a.headers)).json()).enabled).toBe(
		false,
	);
	process.env.RIFFLE_COWORK_SECRET = secret;
	expect((await call(claim, {})).status).toBe(401);
	expect(
		(await call(claim, {}, { authorization: "Bearer " + crypto.randomUUID() }))
			.status,
	).toBe(401);
	expect(await (await call(claim, {}, auth)).json()).toEqual({ job: null });
	for (const { headers } of [a, b]) {
		expect(
			(await call(week, { ...enable, offsetMinutes: 999 }, headers)).status,
		).toBe(400);
		const preferences = await call(
			week + "?offsetMinutes=" + enable.offsetMinutes,
			undefined,
			headers,
		);
		expect((await preferences.json()).enabled).toBe(true);
	}
	const first = await take(),
		second = await take();
	expect(first.job).not.toBe(second.job);
	for (const job of [first, second]) {
		expect(Object.keys(job).sort()).toEqual([
			"days",
			"expires",
			"job",
			"minutes",
			"options",
		]);
		expect(job.days).toBe(1);
		expect(job.minutes).toBe(3);
		expect(job.options).toHaveLength(1);
		expect(Object.keys(job.options[0]!).sort()).toEqual([
			"daysSince",
			"id",
			"kind",
			"reasons",
		]);
		expect(job.options[0]!.kind).toBe("review");
		for (const value of [
			a.userId,
			b.userId,
			book,
			"example.com",
			"Pride",
			idea,
		])
			expect(JSON.stringify(job)).not.toContain(value);
	}
	expect(await (await call(claim, {}, auth)).json()).toEqual({ job: null });
	expect((await reply(first, second.options[0])).status).toBe(409);
	expect((await reply(first, undefined, "Read this secret note")).status).toBe(
		409,
	);
	const result = await Promise.all([reply(first), reply(first)]);
	expect(result.map((r) => r.status).sort()).toEqual([200, 409]);
	const [p, q] = await Promise.all(
		[a, b].map(async ({ headers }) =>
			(await call(week, undefined, headers)).json(),
		),
	);
	expect([p.choice, q.choice].filter(Boolean)).toEqual([
		{ idea, kind: "review", reason: first.options[0]!.reasons[0] },
	]);
	for (const { headers } of [a, b]) {
		expect(
			await (await call(week, { ...enable, enabled: false }, headers)).json(),
		).toEqual({ available: true, enabled: false, week: null, choice: null });
		expect((await (await call(week, undefined, headers)).json()).enabled).toBe(
			false,
		);
	}
	expect((await reply(second)).status).toBe(409);
	expect(await (await call(claim, {}, auth)).json()).toEqual({ job: null });
	await call(week, enable, a.headers);
	expect((await take()).job).toBeTruthy();
});

test("weekly opt-out survives a reload and can be reversed", async () => {
	process.env.RIFFLE_COWORK_SECRET = secret;
	const a = await reader();
	const disable = { ...enable, enabled: false };
	await call(week, disable, a.headers);
	const [row] = await db
		.select()
		.from(tables.weeklyChoices)
		.where(eq(tables.weeklyChoices.userId, a.userId));
	expect(row?.nextAt).toBeNull();
	expect((await (await call(week, undefined, a.headers)).json()).enabled).toBe(
		false,
	);
	expect((await (await call(week, enable, a.headers)).json()).enabled).toBe(
		true,
	);
	await call(week, disable, a.headers);
});

test("expired jobs and suggestions for a cleared history cannot change Stats", async () => {
	process.env.RIFFLE_COWORK_SECRET = secret;
	const a = await reader();
	await call(week, enable, a.headers);
	const job = await take();
	await db
		.update(tables.weeklyChoices)
		.set({ expires: new Date(0) })
		.where(eq(tables.weeklyChoices.userId, a.userId));
	expect((await reply(job)).status).toBe(409);
	const b = await reader();
	await call(week, enable, b.headers);
	const old = await take();
	await db
		.update(tables.readers)
		.set({ data: empty() })
		.where(eq(tables.readers.userId, b.userId));
	expect((await reply(old)).status).toBe(409);
	expect(
		(await (await call(week, undefined, b.headers)).json()).choice,
	).toBeNull();
});

test("Pico requires private consent and matching reader before any provider request", async () => {
	const a = await reader();
	const body = {
		edition: crypto.randomUUID(),
		idea,
		privateBook: true,
		block: 0,
		end: 12,
		selection: "",
		question: "Who is Mira?",
		history: [],
		language: "en",
		voice: false,
	};
	const path = "/v1/pico";
	expect((await call(path, body)).status).toBe(401);
	expect((await call(path, body, a.headers)).status).toBe(403);
	const headers = { ...a.headers, "x-pico-consent": "sarvam" };
	for (const voice of [false, true]) {
		expect(
			(
				await call(
					path,
					{ ...body, voice },
					{ ...headers, origin: "https://other.invalid" },
				)
			).status,
		).toBe(403);
		expect(
			(
				await call(
					path,
					{ ...body, voice },
					{ ...headers, "x-reader": "other" },
				)
			).status,
		).toBe(403);
		expect((await call(path, { ...body, voice }, headers)).status).toBe(503);
	}
	expect(
		(await call(path, { ...body, selection: "x".repeat(1401) }, headers))
			.status,
	).toBe(400);
});

test("Pico resolves every complete catalog book and rejects mismatched anchors", async () => {
	const entries = new Map(
		(await directory(db))
			.filter((item) => item.access === "complete")
			.map((item) => [item.editionId, item]),
	);
	expect(entries.size).toBeGreaterThan(1);
	for (const [edition, item] of entries) {
		const body = {
			edition,
			idea: item.id,
			privateBook: false,
			block: 0,
			question: "What happens?",
			selection: "",
		};
		const source = await picoSource(db, body);
		expect(source?.title).toBe(item.title);
		expect(source?.rows.map((r) => r.ordinal)).toEqual([0]);
	}
	const [a, b] = [...entries.values()];
	expect(
		await picoSource(db, {
			edition: a!.editionId,
			idea: b!.id,
			block: 0,
			privateBook: false,
			question: "",
			selection: "",
		}),
	).toBeUndefined();
});

test("voice renewals are scoped, time bounded and consumed once across concurrent requests", async () => {
	const { issueMinute, claimMinute } = await import("../src/picoMinutes");
	const { sql } = await import("drizzle-orm");
	const a = await reader(),
		b = await reader();
	const token = await issueMinute(db, a.userId);
	expect(await claimMinute(db, a.userId, token)).toBeUndefined();
	await db.execute(sql`update pico_minutes set due=now() where token=${token}`);
	expect(await claimMinute(db, b.userId, token)).toBeUndefined();
	expect(await claimMinute(db, undefined, token)).toBeUndefined();
	const claimed = await Promise.all(
		Array.from({ length: 6 }, () => claimMinute(db, a.userId, token)),
	);
	const next = claimed.filter(Boolean);
	expect(next).toHaveLength(1);
	expect(await claimMinute(db, a.userId, token)).toBeUndefined();
	await db.execute(
		sql`update pico_minutes set due=now()-interval '40 seconds' where token=${next[0]}`,
	);
	expect(await claimMinute(db, a.userId, next[0]!)).toBeUndefined();
	expect((await call("/v1/pico/minute", {}, a.headers)).status).toBe(400);
});

test("a plan accepts only distinct future slots from the same anonymous job", async () => {
	process.env.RIFFLE_COWORK_SECRET = secret;
	const a = await reader();
	// Choose a valid offset with at least one remaining day, even on Sunday.
	const offsetMinutes =
		new Date(Date.now() + 840 * 60000).getUTCDay() === 0 ? 720 : -840;
	await call(week, { enabled: true, offsetMinutes }, a.headers);
	const plan = await (await call(claim, { plan: true }, auth)).json();
	expect(plan.firstDay).toBeLessThan(6);
	expect(plan.options.map((o: { kind: string }) => o.kind)).toContain(
		"related",
	);
	expect(JSON.stringify(plan)).not.toContain(book);
	const [first, second] = plan.options;
	const lead = { id: first.id, reason: first.reasons[0] };
	const next = {
		id: second.id,
		reason: second.reasons[0],
		day: plan.firstDay + 1,
	};
	const submit = (...schedule: object[]) =>
		call(claim + "/" + plan.job, { ...lead, schedule }, auth);
	for (const invalid of [
		{ ...next, day: plan.firstDay },
		{ ...next, id: crypto.randomUUID() },
		{ ...next, ...lead },
		{ ...next, reason: "Invented" },
	]) {
		expect((await submit(invalid)).status).toBe(409);
	}
	expect((await submit(next, next)).status).toBe(409);
	expect((await submit(next)).status).toBe(200);
	expect((await submit(next)).status).toBe(409);
	const prefs = await (await call(week, undefined, a.headers)).json();
	expect(prefs.choice.schedule).toMatchObject([
		{ kind: "review", day: plan.firstDay },
		{ kind: "related", day: plan.firstDay + 1 },
	]);
});
