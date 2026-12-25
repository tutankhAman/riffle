import { eq, and, lte, sql, inArray } from "drizzle-orm";
import { jobs, outbox } from "./schema";
import type { Database } from "./index";
type Job = typeof jobs.$inferSelect;
type Task = Pick<Job, "id" | "kind" | "editionId" | "input">;
export async function enqueue(db: Pick<Database, "transaction">, task: Task) {
	if (!/^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,127}$/.test(task.id))
		throw Error("Invalid job ID");
	return db.transaction(async (tx) => {
		const [inserted] = await tx
			.insert(jobs)
			.values(task)
			.onConflictDoNothing()
			.returning();
		if (inserted) await tx.insert(outbox).values({ id: task.id });
		return Boolean(inserted);
	});
}
export async function pending(db: Database) {
	return db
		.select({ id: outbox.id })
		.from(outbox)
		.where(lte(outbox.due, sql`now()`))
		.orderBy(outbox.due)
		.limit(20);
}
export async function dispatched(db: Database, id: string) {
	// Keep the outbox until processing commits, so lost queue deliveries heal.
	await db
		.update(outbox)
		.set({ due: sql`now()+interval '5 minutes'` })
		.where(and(eq(outbox.id, id), lte(outbox.due, sql`now()`)));
}
export async function claim(db: Database, id: string) {
	return db.transaction(async (tx) => {
		const [job] = await tx
			.select()
			.from(jobs)
			.where(
				and(
					eq(jobs.id, id),
					inArray(jobs.status, ["running", "queued"]),
					lte(jobs.available, sql`now()`),
				),
			)
			.for("update", { skipLocked: true });
		if (!job) return;
		if (job.attempts >= 3) {
			await tx
				.update(jobs)
				.set({ status: "dead", error: "lease_expired", lease: null })
				.where(eq(jobs.id, id));
			await tx.delete(outbox).where(eq(outbox.id, id));
			return;
		}
		const lease = crypto.randomUUID();
		const available = sql`now()+interval '3 minutes'`;
		const [claimed] = await tx
			.update(jobs)
			.set({ status: "running", lease, available, attempts: job.attempts + 1 })
			.where(eq(jobs.id, id))
			.returning();
		if (!claimed) throw Error("Lost claim");
		await tx.update(outbox).set({ due: available }).where(eq(outbox.id, id));
		return { ...claimed, lease };
	});
}
export async function finish(
	db: Database,
	job: Job & { lease: string },
	result: { output: string } | { error: string; retry: boolean },
) {
	return db.transaction(async (tx) => {
		const retry = "error" in result && result.retry && job.attempts < 3;
		const due = sql`now()+${5 * 2 ** job.attempts}*interval '1 second'`;
		const changed = await tx
			.update(jobs)
			.set({
				status: retry ? "queued" : "error" in result ? "dead" : "ready",
				lease: null,
				available: due,
				error: "error" in result ? result.error : null,
				output: "output" in result ? result.output : null,
			})
			.where(
				and(
					eq(jobs.id, job.id),
					eq(jobs.lease, job.lease),
					sql`${jobs.available}>clock_timestamp()`,
				),
			)
			.returning({ id: jobs.id });
		if (!changed.length) return false;
		if (retry)
			await tx.update(outbox).set({ due }).where(eq(outbox.id, job.id));
		else await tx.delete(outbox).where(eq(outbox.id, job.id));
		return true;
	});
}
export async function resume(db: Database, id: string) {
	return db.transaction(async (tx) => {
		const [job] = await tx
			.update(jobs)
			.set({
				status: "queued",
				available: sql`now()`,
				attempts: 0,
				error: null,
			})
			.where(and(eq(jobs.id, id), eq(jobs.status, "dead")))
			.returning();
		if (!job) throw Error("Only dead jobs can resume");
		await tx.insert(outbox).values({ id });
	});
}

// Counts overlap: expired leases are still running and a retry may be overdue.
export async function jobHealth(db: Pick<Database, "select">) {
	const { status, available, attempts } = jobs;
	const [counts] = await db
		.select({
			dead: sql`count(*) filter (where ${status}='dead')`.mapWith(Number),
			expiredLeases:
				sql`count(*) filter (where ${status}='running' and ${available}<=now())`.mapWith(
					Number,
				),
			overdueQueued:
				sql`count(*) filter (where ${status}='queued' and ${available}<now()-interval '5 minutes')`.mapWith(
					Number,
				),
			retriedQueued:
				sql`count(*) filter (where ${status}='queued' and ${attempts}>0)`.mapWith(
					Number,
				),
			running: sql`count(*) filter (where ${status}='running')`.mapWith(Number),
		})
		.from(jobs)
		.where(inArray(status, ["dead", "running", "queued"]));
	return counts!;
}
