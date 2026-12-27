import { timingSafeEqual } from "node:crypto";
import { makePrepared } from "@riffle/core/catalog";
import {
	reasons,
	selectedStep,
	weekly,
	weekOf,
	type Suggestion,
} from "@riffle/core/weekly";
import { tables, type Database } from "@riffle/db";
import { and, eq, gt, lte } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { directory } from "./directory";

const { weeklyChoices: choices, readers } = tables;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

function connectorKey() {
	const key = process.env.RIFFLE_COWORK_SECRET;
	return key && key.length >= 32 ? key : undefined;
}

export async function weekPreferences(db: Database, userId: string) {
	const [settings] = await db
		.select({
			week: choices.week,
			choice: choices.choice,
		})
		.from(choices)
		.where(eq(choices.userId, userId));
	const available = !!connectorKey();
	return {
		available,
		enabled: !!settings,
		week: settings?.week ?? null,
		choice: available ? (settings?.choice ?? null) : null,
	};
}

export async function chooseWeekly(
	db: Database,
	userId: string,
	enabled: boolean,
	offsetMinutes: number,
) {
	if (!enabled) await db.delete(choices).where(eq(choices.userId, userId));
	else if (connectorKey())
		await db
			.insert(choices)
			// Schedule the first poll on the same millisecond clock as claim().
			// Database defaults can have higher precision or a different clock.
			.values({ userId, offsetMinutes, nextAt: new Date() })
			.onConflictDoUpdate({
				target: choices.userId,
				set: { offsetMinutes },
			});
	return weekPreferences(db, userId);
}

export function localWeek(now: number, offsetMinutes: number) {
	const shifted = new Date(now - offsetMinutes * 60000);
	const y = shifted.getUTCFullYear(),
		m = shifted.getUTCMonth(),
		d = shifted.getUTCDate();
	const today = new Date(y, m, d, 12);
	const nextAt = new Date(
		Date.UTC(y, m, d + 7 - ((shifted.getUTCDay() + 6) % 7)) +
			offsetMinutes * 60000,
	);
	return { week: weekOf(today), nextAt, today };
}
async function eligibleWeek(tx: Tx, userId: string, today: Date, now: number) {
	const [reader] = await tx
		.select({ data: readers.data })
		.from(readers)
		.where(eq(readers.userId, userId));
	if (!reader || !Object.keys(reader.data.history).length) return;
	const stories = (await directory(tx)).map((item) => makePrepared(item));
	return weekly(reader.data, stories, today, now);
}

// Only the Riffle server can translate one-time candidate IDs back to catalog
// passages. No account ID, calendar date, book, answer or free text crosses out.
async function claim(db: Database) {
	return db.transaction(async (tx) => {
		const now = Date.now();
		const waiting = await tx
			.select()
			.from(choices)
			.where(lte(choices.nextAt, new Date(now)))
			.orderBy(choices.nextAt)
			.limit(5)
			.for("update", { skipLocked: true });
		for (const reader of waiting) {
			const { today, week, nextAt } = localWeek(now, reader.offsetMinutes);
			const where = eq(choices.userId, reader.userId);
			if (reader.week === week) {
				await tx.update(choices).set({ nextAt }).where(where);
				continue;
			}
			const data = await eligibleWeek(tx, reader.userId, today, now);
			if (!data?.steps.length) {
				await tx
					.update(choices)
					.set({
						week: null,
						job: null,
						expires: null,
						choice: null,
						candidates: null,
						nextAt: new Date(now + 6 * 3600000),
					})
					.where(where);
				continue;
			}
			const job = crypto.randomUUID();
			const expires = new Date(now + 10 * 60000);
			const candidates: Record<string, Omit<Suggestion, "reason">> = {};
			const options = data.steps.map(({ story, kind, at }) => {
				const id = crypto.randomUUID();
				candidates[id] = { kind, idea: story.id };
				return {
					id,
					kind,
					daysSince: Math.max(0, Math.floor((now - at) / 86400000)),
					reasons: reasons[kind],
				};
			});
			await tx
				.update(choices)
				.set({ week, job, expires, candidates, choice: null, nextAt })
				.where(where);
			return {
				job,
				expires,
				days: data.active,
				minutes: Math.floor(data.ms / 60000),
				options,
			};
		}
		return { job: null };
	});
}
async function finish(db: Database, job: string, id: string, reason: string) {
	return db.transaction(async (tx) => {
		const now = Date.now();
		const [reader] = await tx
			.select()
			.from(choices)
			.where(and(eq(choices.job, job), gt(choices.expires, new Date(now))))
			.for("update");
		const candidate = reader?.candidates?.[id];
		if (!reader || !candidate) return false;
		const { week, today } = localWeek(now, reader.offsetMinutes);
		if (week !== reader.week) return false;
		const choice = { ...candidate, reason };
		const data = await eligibleWeek(tx, reader.userId, today, now);
		if (!data || !selectedStep(data.steps, choice)) return false;
		await tx
			.update(choices)
			.set({ choice, job: null, candidates: null, expires: null })
			.where(eq(choices.job, job));
		return true;
	});
}

// Cowork custom HTTPS API. The connector credential has no reader privileges.
export function coworkRoutes(db: Database) {
	return new Elysia({ prefix: "/v1/cowork" })
		.onBeforeHandle(({ request, status }) => {
			const key = connectorKey();
			if (!key) return status(404, { error: "missing" });
			const auth = Buffer.from(request.headers.get("authorization") ?? "");
			const expected = Buffer.from("Bearer " + key);
			if (auth.length !== expected.length || !timingSafeEqual(auth, expected))
				return status(401, { error: "unauthorized" });
		})
		.post("/week", () => claim(db), {
			body: t.Object({}, { additionalProperties: false }),
		})
		.post(
			"/week/:job",
			async ({ body, params, status }) =>
				(await finish(db, params.job, body.id, body.reason))
					? { accepted: true }
					: status(409, { error: "unavailable" }),
			{
				params: t.Object({ job: t.String({ format: "uuid" }) }),
				body: t.Object(
					{
						id: t.String({ format: "uuid" }),
						reason: t.String({ minLength: 1, maxLength: 96 }),
					},
					{ additionalProperties: false },
				),
			},
		);
}
