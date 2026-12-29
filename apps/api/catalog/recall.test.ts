import { expect, test } from "bun:test";
import type { Reflection } from "@riffle/ai/prism";
import { connect, type Database, tables } from "@riffle/db";
import { eq } from "drizzle-orm";
import { recallRoutes } from "../src/recall";

const origin = "http://localhost:4173";
const idea = "pride-and-prejudice-v1-2";
const answer = "मिस्टर बेनेट ने ही बिंगले से मुलाकात की थी।";
function post(body: unknown, sender = origin) {
	return new Request(origin + "/v1/recall", {
		method: "POST",
		headers: { origin: sender, "content-type": "application/json" },
		body: JSON.stringify(body),
	});
}

test("invalid reflections and cross-origin requests never reach storage or the assessor", async () => {
	let calls = 0;
	const db = new Proxy({} as Database, {
		get() {
			calls++;
			throw Error("Unexpected DB access");
		},
	});
	const app = recallRoutes(db, origin, {
		assess: async () => {
			calls++;
			return "success";
		},
	});
	for (const invalid of [
		{ idea, answer: "  " },
		{ idea: "?", answer },
		{ idea, answer: answer.repeat(100) },
	]) {
		const response = await app.handle(post(invalid));
		expect(response.status).toBe(400);
		expect(await response.text()).not.toContain(answer);
	}
	expect(
		(await app.handle(post({ idea, answer }, "https://example.org"))).status,
	).toBe(403);
	expect(calls).toBe(0);
});

test("recall uses the published source, returns only an outcome and rechecks withdrawal", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url, 1);
	const filter = eq(tables.ideas.id, idea);
	const inputs: Reflection[] = [];
	const app = recallRoutes(db, origin, {
		assess: async (input) => {
			inputs.push(input);
			if (inputs.length === 2) throw new Error(answer);
			if (inputs.length === 3) return "incorrect";
			if (inputs.length === 4)
				await db.update(tables.ideas).set({ published: false }).where(filter);
			return "partial";
		},
	});
	try {
		expect(
			(await app.handle(post({ idea: "unknown-id", answer }))).status,
		).toBe(404);
		expect(inputs).toHaveLength(0);
		const response = await app.handle(post({ idea, answer }));
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(await response.json()).toEqual({ outcome: "partial" });
		expect(inputs).toEqual([
			{
				source:
					"Mr. Bennet was among the earliest of those who waited on Mr. Bingley. He had always intended to visit him, though to the last always assuring his wife that he should not go; and till the evening after the visit was paid she had no knowledge of it. It was then disclosed in the following manner. Observing his second daughter employed in trimming a hat, he suddenly addressed her with,--",
				prompt: "Who had already paid Bingley a visit?",
				reference: "Mr. Bennet.",
				answer,
			},
		]);
		const fallback = await app.handle(post({ idea, answer }));
		expect(await fallback.json()).toEqual({ outcome: "uncertain" });
		const contrary = await app.handle(
			post({ idea, answer: "Mr. Bennet never visited Bingley." }),
		);
		expect(contrary.status).toBe(200);
		expect(await contrary.json()).toEqual({ outcome: "incorrect" });
		expect((await app.handle(post({ idea, answer }))).status).toBe(404);
		expect((await app.handle(post({ idea, answer }))).status).toBe(404);
		expect(inputs).toHaveLength(4);
	} finally {
		await db.update(tables.ideas).set({ published: true }).where(filter);
		await db.$client.close();
	}
});

test("the assessor sees the revised recall pair with its original passage", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url, 1);
	const inputs: Reflection[] = [];
	const app = recallRoutes(db, origin, {
		assess: async (input) => {
			inputs.push(input);
			return "success";
		},
	});
	try {
		await app.handle(
			post({ idea: "on-the-origin-of-species-v1-12", answer: "Hawks" }),
		);
		expect(inputs[0]?.prompt).toBe(
			"Which birds of prey does Darwin say hunt by sight?",
		);
		expect(inputs[0]?.reference).toBe("Hawks.");
		expect(inputs[0]?.source).toMatch(/hawks/i);
	} finally {
		await db.$client.close();
	}
});

test("Recall translates published questions and feedback only, and rechecks availability", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url, 1);
	const id = "pride-and-prejudice-v1-1";
	const filter = eq(tables.ideas.id, id);
	const sent: unknown[] = [];
	const copy = {
		question: "கேள்வி",
		captured: "பதில்",
		missing: "விளக்கம்",
		reason: "காரணம்",
	};
	const app = recallRoutes(
		db,
		origin,
		{ assess: async () => "uncertain" },
		async (_, owner, fields, locale) => {
			sent.push({ owner, fields, locale });
			if (sent.length === 2)
				await db.update(tables.ideas).set({ published: false }).where(filter);
			return {
				1: copy.question,
				2: copy.captured,
				3: copy.missing,
				4: copy.reason,
			};
		},
	);
	const request = (locale: string, sender = origin) =>
		app.handle(
			new Request(origin + "/v1/recall/" + id + "/" + locale, {
				method: "POST",
				headers: { origin: sender },
			}),
		);
	try {
		expect((await request("ta", "https://example.org")).status).toBe(403);
		expect((await request("xx")).status).toBe(400);
		expect(sent).toHaveLength(0);
		expect(await (await request("ta")).json()).toEqual(copy);
		expect(sent).toEqual([
			{
				owner: { edition: "pride-and-prejudice-v1" },
				locale: "ta",
				fields: expect.objectContaining({
					1: "What do neighboring families treat the new tenant as?",
					2: "A possible husband for one of their daughters.",
					4: expect.any(String),
					3: expect.stringContaining(
						"The neighboring families have decided it for him.",
					),
				}),
			},
		]);
		expect((await request("hi")).status).toBe(404);
	} finally {
		await db.update(tables.ideas).set({ published: true }).where(filter);
		await db.$client.close();
	}
});
