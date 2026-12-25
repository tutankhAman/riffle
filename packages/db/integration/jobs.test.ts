import { expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { connect, tables } from "../src/index";
import { enqueue, claim, finish, resume, dispatched } from "../src/jobs";
test("an expired lease cannot replace a new result and retries eventually stop", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw new Error("Use isolated test database");
	const db = connect(url);
	const { jobs, outbox } = tables;
	const id = crypto.randomUUID();
	const task = {
		id,
		kind: "parse",
		editionId: "demo",
		input: "private/input",
	} as const;
	async function expire() {
		await db
			.update(jobs)
			.set({ available: sql`now()-interval '1 second'` })
			.where(eq(jobs.id, id));
	}
	try {
		expect(
			(await Promise.all([enqueue(db, task), enqueue(db, task)])).sort(),
		).toEqual([false, true]);
		await dispatched(db, id);
		const winners = (await Promise.all([claim(db, id), claim(db, id)])).filter(
			Boolean,
		);
		expect(winners.length).toBe(1);
		await expire();
		const newer = await claim(db, id);
		expect(await finish(db, winners[0]!, { output: "stale" })).toBe(false);
		expect(await finish(db, newer!, { error: "timeout", retry: true })).toBe(
			true,
		);
		expect(await claim(db, id)).toBeUndefined();
		await expire();
		const third = await claim(db, id);
		expect(await finish(db, third!, { error: "timeout", retry: true })).toBe(
			true,
		);
		expect(
			await db.select().from(outbox).where(eq(outbox.id, id)),
		).toHaveLength(0);
		await resume(db, id);
		const replay = await claim(db, id);
		expect(await finish(db, replay!, { output: "valid" })).toBe(true);
		expect(await claim(db, id)).toBeUndefined();
		expect(await enqueue(db, task)).toBe(false);
	} finally {
		await db.delete(outbox).where(eq(outbox.id, id));
		await db.delete(jobs).where(eq(jobs.id, id));
		await db.$client.close();
	}
});
