import { conversationService } from "./conversation";
import { chooseWeekly, weekPreferences } from "./weekly";
import { readingKey, meterReading } from "./readingBudget";
import { transcription } from "./transcribe";
import { cloud, usage } from "./cloud";
import type { profilePhotos } from "./photos";
import { privateShelf } from "./imports";
import { Elysia, t } from "elysia";
import { and, eq, gte, count } from "drizzle-orm";
import { tables, type Database } from "@riffle/db";
import type { createAuth } from "@riffle/auth/server";
import { summary } from "@riffle/core/library";
import { readerCatalog, loadReader, lockReader, synchronize } from "./sync";
const envelope = {
	owner: t.String({ maxLength: 128 }),
	revision: t.Integer({ minimum: 0 }),
	epoch: t.Integer({ minimum: 0 }),
};
const uuid = t.String({ format: "uuid" });
const batch = t.Object(
	{ ...envelope, events: t.Array(t.Unknown(), { minItems: 1, maxItems: 100 }) },
	{ additionalProperties: false },
);
export function privateRoutes(
	db: Database,
	auth: ReturnType<typeof createAuth>,
	origin: string,
	photos: ReturnType<typeof profilePhotos>,
) {
	const shelf = privateShelf(db);
	// Register GET explicitly so the integrated site's GET fallback cannot shadow imports.
	async function handleImport({
		request,
		userId,
	}: {
		request: Request;
		userId: string;
	}) {
		try {
			return await shelf(userId, request);
		} catch {
			return Response.json({ error: "invalid_request" }, { status: 400 });
		}
	}
	const dictate = transcription(readingKey(), (bytes) =>
		meterReading(db, "dictate", bytes, 300000),
	);
	const converse = conversationService(db);
	const transcribe = transcription(
		cloud ? process.env.SARVAM_API_KEY : readingKey(),
		(bytes) =>
			cloud
				? usage(db, "saaras", bytes)
				: meterReading(db, "saaras", bytes, 300000),
	);
	const { reports, editions, ideas } = tables;
	return new Elysia({ prefix: "/v1" })
		.resolve(async ({ request, status, set }) => {
			if (request.method !== "GET" && request.headers.get("origin") !== origin)
				return status(403, { error: "origin" });
			const { response: session, headers } = await auth.api.getSession({
				headers: request.headers,
				returnHeaders: true,
			});
			const cookies = headers.getSetCookie();
			if (cookies.length) set.headers["set-cookie"] = cookies;
			if (!session) return status(401, { error: "unauthorized" });
			const userId = session.user.id;
			async function sync(input: Parameters<typeof synchronize>[2]) {
				const result = await synchronize(db, userId, input);
				if (!("error" in result)) return result;
				if (result.error === "owner") return status(403, result);
				if (result.error === "invalid") return status(400, result);
				return status(409, result);
			}
			return { userId, sync };
		})
		.post(
			"/notes/dictate",
			({ userId, request, status }) => {
				if (request.headers.get("x-reader") !== userId)
					return status(403, { error: "owner" });
				const vocabulary =
					request.headers.get("x-book") === "pride-and-prejudice"
						? ["Bennet", "Bingley", "Darcy", "Netherfield"]
						: [];
				return dictate(userId, request, { vocabulary });
			},
			{ parse: "none" },
		)
		.post(
			"/recall/conversation",
			({ userId, request, status, body }) => {
				if (request.headers.get("x-reader") !== userId)
					return status(403, { error: "owner" });
				return converse(userId, body.idea, body.language, request.signal);
			},
			{
				body: t.Object(
					{
						idea: t.String({ minLength: 1, maxLength: 80 }),
						language: t.Union([t.Literal("en"), t.Literal("hi")]),
					},
					{ additionalProperties: false },
				),
			},
		)
		.post(
			"/recall/transcribe",
			({ userId, request }) => transcribe(userId, request),
			{ parse: "none" },
		)
		.get("/me/imports/*", handleImport)
		.all("/me/imports/*", handleImport, { parse: "none" })
		.put("/me/profile", ({ userId, request }) => photos.edit(userId, request), {
			parse: "none",
		})
		.all("/me/photo", ({ userId, request }) => photos.handle(userId, request), {
			parse: "none",
		})
		.get(
			"/me/week",
			({ userId, request, status, query }) =>
				request.headers.get("x-reader") === userId
					? weekPreferences(db, userId, query.offsetMinutes)
					: status(403, { error: "owner" }),
			{
				query: t.Object({
					offsetMinutes: t.Optional(t.Integer({ minimum: -840, maximum: 720 })),
				}),
			},
		)
		.post(
			"/me/week",
			({ userId, request, status, body }) =>
				request.headers.get("x-reader") === userId
					? chooseWeekly(db, userId, body.enabled, body.offsetMinutes)
					: status(403, { error: "owner" }),
			{
				body: t.Object(
					{
						enabled: t.Boolean(),
						offsetMinutes: t.Integer({ minimum: -840, maximum: 720 }),
					},
					{ additionalProperties: false },
				),
			},
		)
		.get("/me/library", ({ userId }) => loadReader(db, userId))
		.get(
			"/me/profile",
			async ({ userId, query }) => {
				// Activity is keyed to the reader’s local calendar, even on UTC hosts.
				const now = new Date();
				const day = new Date(
					now.getTime() -
						(query.offsetMinutes ?? now.getTimezoneOffset()) * 60000,
				);
				const today = new Date(
					day.getUTCFullYear(),
					day.getUTCMonth(),
					day.getUTCDate(),
					12,
				);
				const { data } = await loadReader(db, userId);
				const catalog = await readerCatalog(db, {
					books: Object.keys(data.history),
				});
				return {
					...summary(data, [...catalog.books.values()], today),
					discovered: Object.keys(data.history).length,
					saved: data.saved.length,
				};
			},
			{
				query: t.Object({
					offsetMinutes: t.Optional(t.Integer({ minimum: -840, maximum: 720 })),
				}),
			},
		)
		.post("/me/events", ({ body, sync }) => sync({ ...body, kind: "events" }), {
			body: batch,
		})
		.post("/me/merge", ({ body, sync }) => sync({ ...body, kind: "merge" }), {
			body: t.Object(
				{
					...envelope,
					id: uuid,
					consent: t.Literal(true),
					choice: t.Union([t.Literal("account"), t.Literal("guest")]),
					guest: t.Unknown(),
				},
				{ additionalProperties: false },
			),
		})
		.delete(
			"/me/history",
			({ body, sync }) => sync({ ...body, kind: "erase" }),
			{
				body: t.Object(
					{
						...envelope,
						book: t.Optional(t.String({ minLength: 1, maxLength: 80 })),
					},
					{ additionalProperties: false },
				),
			},
		)
		.post(
			"/reports",
			async ({ body, userId, status }) => {
				if (body.owner !== userId) return status(403, { error: "owner" });
				return db.transaction(async (tx) => {
					if (!(await lockReader(tx, userId)))
						return status(401, { error: "unauthorized" });
					const [usage] = await tx
						.select({ n: count() })
						.from(reports)
						.where(
							and(
								eq(reports.userId, userId),
								gte(reports.createdAt, new Date(Date.now() - 3600000)),
							),
						);
					if ((usage?.n ?? 0) >= 10) return status(429, { error: "limit" });
					const [row] = await tx
						.select({ blocks: ideas.paragraphs })
						.from(ideas)
						.innerJoin(editions, eq(ideas.editionId, editions.id))
						.where(
							and(
								eq(ideas.id, body.idea),
								eq(ideas.published, true),
								eq(editions.published, true),
								eq(editions.original, true),
							),
						);
					if (!row || body.paragraph > row.blocks.length)
						return status(404, { error: "missing" });
					const id = crypto.randomUUID();
					await tx.insert(reports).values({
						id,
						userId,
						ideaId: body.idea,
						paragraph: body.paragraph,
						reason: body.reason,
					});
					return { id };
				});
			},
			{
				body: t.Object({
					owner: envelope.owner,
					idea: t.String({ maxLength: 80 }),
					paragraph: t.Integer({ minimum: 1 }),
					reason: t.String({ minLength: 1, maxLength: 256 }),
				}),
			},
		);
}
