import { expect, test } from "bun:test";
import { connect, tables, type Database } from "@riffle/db";
import type { Reflection } from "@riffle/ai/prism";
import { eq } from "drizzle-orm";
import { recallRoutes } from "../src/recall";

const origin = "http://localhost:4173";
const idea = "the-rain-yard-v1-2";
const answer = "रेत पर गीली लकीर छत की नाली तक गई थी।";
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
			if (inputs.length === 3)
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
					"The caretaker blamed a broken pipe. Mina lifted the stone with him. A wet line in the sand led all the way back to the roof drain.",
				prompt: "What pointed away from a broken pipe?",
				reference: "A wet trail in the sand led back to the roof drain.",
				answer,
			},
		]);
		const fallback = await app.handle(post({ idea, answer }));
		expect(await fallback.json()).toEqual({ outcome: "uncertain" });
		expect((await app.handle(post({ idea, answer }))).status).toBe(404);
		expect((await app.handle(post({ idea, answer }))).status).toBe(404);
		expect(inputs).toHaveLength(3);
	} finally {
		await db.update(tables.ideas).set({ published: true }).where(filter);
		await db.$client.close();
	}
});
