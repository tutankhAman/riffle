import { expect, test } from "bun:test";
import { eq, inArray, sql } from "drizzle-orm";
import { connect, tables } from "../src/index";
import {
	enqueue,
	claim,
	finish,
	resume,
	dispatched,
	jobHealth,
} from "../src/jobs";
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

test("job health reports aggregate lease and queue pressure without private job details", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw new Error("Use isolated test database");
	const db = connect(url);
	const { jobs } = tables;
	try {
		await db.transaction(
			async (tx) => {
				const baseline = await jobHealth(tx);
				const task = () => ({
					id: crypto.randomUUID(),
					kind: "parse" as const,
					editionId: "demo",
					input: "private/input",
				});
				const running = () => ({
					...task(),
					status: "running" as const,
					lease: crypto.randomUUID(),
				});
				const late = sql`now()-interval '6 minutes'`;
				const future = sql`now()+interval '1 minute'`;
				const ids = await tx
					.insert(jobs)
					.values([
						{ ...task(), status: "dead", attempts: 3, error: "private error" },
						{ ...running(), available: sql`now()` },
						{ ...running(), available: future },
						{ ...task(), available: late },
						{ ...task(), available: late, attempts: 1 },
						{ ...task(), available: future, attempts: 2 },
						{
							...task(),
							available: sql`now()-interval '5 minutes'`,
							attempts: 1,
						},
						{ ...task(), status: "ready", available: late, attempts: 2 },
						{ ...task(), status: "withdrawn", available: late, attempts: 2 },
					])
					.returning({ id: jobs.id });
				expect(await jobHealth(tx)).toEqual({
					dead: baseline.dead + 1,
					expiredLeases: baseline.expiredLeases + 1,
					overdueQueued: baseline.overdueQueued + 2,
					retriedQueued: baseline.retriedQueued + 3,
					running: baseline.running + 2,
				});
				await tx.delete(jobs).where(
					inArray(
						jobs.id,
						ids.map(({ id }) => id),
					),
				);
			},
			{ isolationLevel: "repeatable read" },
		);
	} finally {
		await db.$client.close();
	}
});
