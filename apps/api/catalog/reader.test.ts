import { expect, test } from "bun:test";
import { connect, tables } from "@riffle/db";
import { eq } from "drizzle-orm";
import { createApp } from "../src/app";
test("a prepared edition serves the original only until withdrawal", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url, 1);
	const origin = "http://localhost:4173";
	const app = createApp(db, origin, crypto.randomUUID() + crypto.randomUUID());
	const id = "pride-and-prejudice-v1";
	const where = eq(tables.editions.id, id);
	const read = () =>
		app.handle(
			new Request(
				origin + "/v1/editions/" + id + "/reader?idea=" + id + "-1&paragraph=1",
			),
		);
	try {
		const result = await read();
		expect(result.status).toBe(200);
		const { en, hi } = await result.json();
		expect(en[0]).toContain("the rightful property");
		expect(hi).toEqual([]);
		await db.update(tables.editions).set({ published: false }).where(where);
		try {
			expect((await read()).status).toBe(404);
		} finally {
			await db.update(tables.editions).set({ published: true }).where(where);
		}
	} finally {
		await db.$client.close();
	}
});
