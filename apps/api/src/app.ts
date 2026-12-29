import { discoverMetrics } from "./discoverMetrics";
import { friendsRoutes } from "./friends";
import { picoRoutes } from "./pico";
import { voiceConfig } from "./conversation";
import { coworkRoutes } from "./weekly";
import { readingKey } from "./readingBudget";
import { comparisonRoutes } from "./compare";
import { maxAudioBytes } from "./transcribe";
import { profilePhotos } from "./photos";
import { cloud, scoped, usage } from "./cloud";
import { Prism } from "@riffle/ai/prism";
import { streamBulbul, type BulbulClip } from "@riffle/ai/speech";
import { audioRoutes } from "./audio";
import { recallRoutes } from "./recall";
import { allStories, isPrepared, storyEdition } from "@riffle/core/catalog";
import { directoryRoutes, eligible as preparedAccess } from "./directory";
import { feedRoutes } from "./feed";
import { privateRoutes } from "./private";
import { Elysia, t } from "elysia";
import { and, eq, asc, or, isNull, isNotNull, sql } from "drizzle-orm";
import { tables, type Database } from "@riffle/db";
import { createAuth } from "@riffle/auth/server";

export function createApp(db: Database, origin: string, secret: string) {
	const speak = cloud
		? async (clip: BulbulClip) => {
				await usage(db, "bulbul", Array.from(clip.text).length);
				return streamBulbul(clip, process.env.SARVAM_API_KEY!, true);
			}
		: undefined;
	const photos = profilePhotos(db);
	const auth = createAuth(db, origin, secret, photos);
	const { books, editions, ideas, manifests, supports } = tables;
	// Only the built-in fixture pairs can be read without a catalog manifest.
	const fixtures = (
		process.env.RIFFLE_SERVE_SITE === "true" ||
		process.env.NODE_ENV === "production"
			? []
			: allStories
	)
		.filter((item) => !isPrepared(item))
		.map((item) =>
			and(eq(ideas.id, item.id), eq(editions.id, storyEdition(item))),
		);
	const eligible = or(
		and(preparedAccess, isNotNull(supports.ideaId)),
		and(
			isNull(manifests.editionId),
			eq(editions.published, true),
			eq(ideas.published, true),
			or(...fixtures) ?? sql`false`,
		),
	);
	return (
		new Elysia({
			serve: { maxRequestBodySize: 16 * 1024 * 1024 + 256 * 1024 },
		})
			.onRequest(async ({ set, request, status }) => {
				set.headers["x-request-id"] = crypto.randomUUID();
				set.headers["cache-control"] = "no-store";
				const path = new URL(request.url).pathname;
				if (
					path === "/v1/metrics/discover" &&
					Number(request.headers.get("content-length")) > 512
				)
					return status(413, { error: "too_large" });
				if (cloud && request.method === "POST" && path === "/v1/recall") {
					if (request.headers.get("origin") !== origin)
						return status(403, { error: "origin" });
					if (!(await auth.api.getSession({ headers: request.headers })))
						return status(401, { error: "sign_in" });
				}
				if (
					!["GET", "HEAD"].includes(request.method) &&
					!/^\/v1\/me\/imports\/(shelf|chunk)$/.test(
						new URL(request.url).pathname,
					) &&
					(request.headers.has("transfer-encoding") ||
						Number(request.headers.get("content-length")) >
							(path === "/v1/recall/transcribe" || path === "/v1/notes/dictate"
								? maxAudioBytes
								: 256 * 1024))
				)
					return status(413, { error: "too_large" });
			})
			.onError(({ code, status }) => {
				if (code === "VALIDATION" || code === "PARSE")
					return status(400, { error: "invalid_request" });
				if (code === "NOT_FOUND") return status(404, { error: "missing" });
				return status(500, { error: "unavailable" });
			})
			// Register GET explicitly so the integrated site's GET /* fallback
			// cannot shadow Better Auth's session check on a fresh page.
			.get("/api/auth/*", ({ request }) => auth.handler(request))
			.all("/api/auth/*", ({ request }) => auth.handler(request), {
				parse: "none",
			})
			.get("/v1/books/:id", async ({ params, status }) => {
				const rows = await db
					.select({
						book: books,
						edition: editions,
						id: ideas.id,
						chapter: ideas.chapter,
					})
					.from(books)
					.innerJoin(editions, eq(books.id, editions.bookId))
					.innerJoin(ideas, eq(ideas.editionId, editions.id))
					.leftJoin(manifests, eq(manifests.editionId, editions.id))
					.leftJoin(supports, eq(supports.ideaId, ideas.id))
					.where(and(eq(books.id, params.id), eligible))
					.orderBy(asc(editions.version), asc(ideas.ordinal))
					.limit(100);
				if (!rows[0]) return status(404, { error: "missing" });
				return {
					book: rows[0].book,
					chapters: rows.map(({ id, chapter, edition }) => ({
						id,
						chapter,
						edition,
					})),
				};
			})
			.get(
				"/v1/editions/:id/reader",
				async ({ params, query, status }) => {
					const [row] = await db
						.select({ idea: ideas })
						.from(editions)
						.innerJoin(ideas, eq(ideas.editionId, editions.id))
						.leftJoin(manifests, eq(manifests.editionId, editions.id))
						.leftJoin(supports, eq(supports.ideaId, ideas.id))
						.where(
							and(
								eligible,
								eq(editions.original, true),
								eq(editions.id, params.id),
								eq(ideas.id, query.idea),
							),
						)
						.limit(1);
					if (!row || query.paragraph > row.idea.paragraphs.length)
						return status(404, { error: "missing" });
					return {
						idea: row.idea.id,
						paragraph: query.paragraph,
						en: row.idea.paragraphs,
						hi: row.idea.paragraphsHi,
					};
				},
				{
					query: t.Object({
						idea: t.String({ maxLength: 80 }),
						paragraph: t.Integer({ minimum: 1 }),
					}),
				},
			)
			.use(
				audioRoutes(
					db,
					origin,
					cloud ? scoped("narration/") : undefined,
					undefined,
					speak,
					undefined,
					cloud
						? async (headers) => !!(await auth.api.getSession({ headers }))
						: undefined,
				),
			)
			.use(
				recallRoutes(
					db,
					origin,
					cloud
						? Prism.hosted(process.env.SARVAM_API_KEY!, (tokens) =>
								usage(db, "prism", tokens),
							)
						: undefined,
				),
			)
			.get("/v1/reading/features", () => ({
				dictate: Boolean(readingKey()),
				speech: cloud || Boolean(readingKey()),
				conversation: Boolean(voiceConfig()),
			}))
			.use(friendsRoutes(db, auth, origin))
			.use(coworkRoutes(db))
			.use(picoRoutes(db, auth, origin))
			.use(comparisonRoutes(db, auth, origin))
			.use(discoverMetrics(origin))
			.use(directoryRoutes(db))
			.use(feedRoutes(db, auth))
			.use(privateRoutes(db, auth, origin, photos))
	);
}
export type App = ReturnType<typeof createApp>;
