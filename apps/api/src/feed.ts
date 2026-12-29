import { latest, withRevision } from "./catalogCache";
import type { createAuth } from "@riffle/auth/server";
import { digest } from "@riffle/core/edition";
import { displayGenre, empty, genres } from "@riffle/core/library";
import { type Profile, rankPage } from "@riffle/core/ranking";
import { type Database, tables } from "@riffle/db";
import { and, asc, eq, getTableColumns, gt, inArray, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { eligible } from "./directory";
import { withSetup } from "./openings";

const {
	books,
	ideas,
	editions,
	manifests,
	supports,
	readers,
	feedSessions: sessions,
} = tables;
const uuid = t.String({ format: "uuid" });
const slug = t.String({ minLength: 1, maxLength: 80, pattern: "^[a-z0-9-]+$" });
const prefs = t.Array(slug, { maxItems: 64, uniqueItems: true });
const input = t.Object(
	{
		requestId: uuid,
		mode: t.Union([t.Literal("mixed"), t.Literal("book")]),
		edition: t.Optional(slug),
		locale: t.Union([t.Literal("en"), t.Literal("hi")]),
		cursor: t.Optional(
			t.String({ pattern: "^[0-9a-f-]{36}[.][0-9a-f-]{36}$", maxLength: 73 }),
		),
		genres: t.Array(t.String({ maxLength: 40 }), {
			maxItems: 8,
			uniqueItems: true,
		}),
		likes: prefs,
		preferred: prefs,
		avoided: prefs,
		coverage: t.Optional(
			t.Object(
				{
					version: uuid,
					positions: t.Array(t.Integer({ minimum: 0, maximum: 10000000 }), {
						maxItems: 1024,
						uniqueItems: true,
					}),
				},
				{ additionalProperties: false },
			),
		),
		recent: t.Optional(t.Array(slug, { maxItems: 1024, uniqueItems: true })),
	},
	{ additionalProperties: false },
);
const card = t.Object({
	id: t.String(),
	setup: t.Optional(t.String()),
	hook: t.String(),
	hookHi: t.String(),
	topic: t.String(),
	reveal: t.String(),
	prompt: t.String(),
	answer: t.String(),
});
type RequestBody = typeof input.static;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
const ttl = 30 * 60;
// Limit session history independently of the pool so every title can rank.
const maxPages = 96;

async function loadProfile(
	tx: Tx,
	owner: string | null,
	body: RequestBody,
): Promise<Profile> {
	if (!owner) return body;
	const [snapshot] = await tx
		.select({ data: readers.data })
		.from(readers)
		.where(eq(readers.userId, owner));
	const data = snapshot?.data ?? empty();
	return {
		genres: data.taste.genres,
		likes: data.likes,
		preferred: [],
		avoided: [],
		data,
	};
}

async function loadCandidates(tx: Tx) {
	const rows = await tx
		.select({
			id: ideas.id,
			book: books.id,
			edition: editions.id,
			author: books.author,
			genre: books.genre,
			topic: supports.topic,
		})
		.from(ideas)
		.innerJoin(editions, eq(ideas.editionId, editions.id))
		.innerJoin(manifests, eq(manifests.editionId, editions.id))
		.innerJoin(books, eq(editions.bookId, books.id))
		.innerJoin(supports, eq(supports.ideaId, ideas.id))
		.where(eligible)
		.orderBy(
			asc(editions.id),
			asc(supports.ordinal),
			asc(supports.start),
			asc(ideas.ordinal),
		);
	return {
		pool: rows.map((row) => ({ ...row, genre: displayGenre(row.genre) })),
		ids: rows.map((row) => row.id).sort(),
	};
}
type CandidateCache = ReturnType<
	typeof latest<Awaited<ReturnType<typeof loadCandidates>>>
>;

async function selectPage(
	candidates: CandidateCache,
	tx: Tx,
	state: typeof sessions.$inferSelect & { catalogVersion: string },
	body: RequestBody,
) {
	const prior = state.pages.flatMap((page) => page.ids);
	const version = state.catalogVersion;
	if (!version) throw Error("Missing catalog version");
	const { pool: index, ids: catalogIds } = await candidates(version, () =>
		loadCandidates(tx),
	);
	const pool = state.editionId
		? index.filter((row) => row.edition === state.editionId)
		: index;
	const used = new Set(prior);
	let remaining = 0;
	let ids: string[];
	let balance = state.balance;
	if (state.editionId) {
		const available = pool.filter((row) => !used.has(row.id));
		remaining = available.length;
		ids = available.slice(0, 15).map((row) => row.id);
	} else {
		for (const row of pool) if (!used.has(row.id)) remaining++;
		const profile = await loadProfile(tx, state.userId, body);
		if (!state.userId && body.coverage && body.coverage.version === version) {
			profile.recent = body.coverage.positions.flatMap(
				(position) => catalogIds[position] ?? [],
			);
		}
		const page = rankPage(pool, profile, Date.now(), prior, balance);
		ids = page.picks.map((p) => p.id);
		balance = page.balance;
	}
	const next =
		ids.length < remaining ? state.id + "." + crypto.randomUUID() : null;
	const page = { ids, next, request: body.requestId };
	// Keep a bounded replay window plus one checkpoint of covered IDs.
	// PostgreSQL appends only the new payload on ordinary requests.
	const pages =
		state.pages.length < maxPages
			? sql`${sessions.pages} || ${JSON.stringify([page])}::text::jsonb`
			: compactPages(state.pages, page);
	await tx
		.update(sessions)
		.set({ pages, balance })
		.where(eq(sessions.id, state.id));
	return page;
}

type Page = (typeof sessions.$inferSelect.pages)[number];
export function compactPages(pages: readonly Page[], next: Page) {
	const cut = Math.floor(pages.length / 2);
	const checkpoint = {
		request: "",
		ids: pages.slice(0, cut).flatMap((page) => page.ids),
		next: pages[cut - 1]!.next,
	};
	return [checkpoint, ...pages.slice(cut), next];
}

async function deliver(tx: Tx, ids: string[]) {
	if (!ids.length) return [];
	// Hydrate only the requested cards, rechecking publication even on replay.
	const live = await tx
		.select({
			id: ideas.id,
			hook: ideas.hook,
			hookHi: ideas.hookHi,
			topic: supports.topic,
			reveal: supports.reveal,
			prompt: supports.prompt,
			answer: supports.answer,
		})
		.from(ideas)
		.innerJoin(editions, eq(ideas.editionId, editions.id))
		.innerJoin(manifests, eq(manifests.editionId, editions.id))
		.innerJoin(supports, eq(supports.ideaId, ideas.id))
		.where(and(eligible, inArray(ideas.id, ids)));
	const byId = new Map(live.map((row) => [row.id, withSetup(row)]));
	return ids.flatMap((id) => byId.get(id) ?? []);
}

async function feed(
	versioned: boolean,
	candidates: CandidateCache,
	tx: Tx,
	body: RequestBody,
	userId: string | null,
	guest: string | null,
) {
	const start = digest([userId, body.requestId]);
	const editionId = body.edition ?? null;
	const cursor = body.cursor;
	// Fetch the publication token in the same round trip as the session.
	const fields = {
		...getTableColumns(sessions),
		catalogVersion: versioned
			? sql<string>`(select revision from catalog_revision)`
			: sql<string>`gen_random_uuid()`,
	};
	let created;
	if (!cursor) {
		// Bound reclamation work per new session. Never lock a session currently serving another request.
		await tx.execute(sql`delete from feed_sessions where id in (
   select id from feed_sessions where expires_at<=now() order by expires_at limit 32 for update skip locked
  )`);
		[created] = await tx
			.insert(sessions)
			.values({
				id: crypto.randomUUID(),
				start,
				userId,
				guest: userId ? null : (guest ?? crypto.randomUUID()),
				editionId,
				expires: new Date(Date.now() + ttl * 1000),
			})
			.onConflictDoNothing()
			.returning(fields);
	}
	const session =
		created ??
		(
			await tx
				.select(fields)
				.from(sessions)
				.where(
					and(
						cursor
							? eq(sessions.id, cursor.slice(0, 36))
							: eq(sessions.start, start),
						gt(sessions.expires, sql`now()`),
					),
				)
				.for("update")
		)[0];
	if (!session || session.userId !== userId || session.editionId !== editionId)
		return;
	if (!userId && (cursor || guest) && session.guest !== guest) return;
	const pos = cursor
		? session.pages.findIndex((p) => p.next === cursor) + 1
		: 0;
	if ((cursor && !pos) || (!pos && session.pages[0]?.request === "")) return;
	const original = session.pages.findIndex((p) => p.request === body.requestId);
	if (original !== -1 && original !== pos) return;
	const page =
		session.pages[pos] ?? (await selectPage(candidates, tx, session, body));
	return {
		guest: session.guest,
		payload: {
			session: session.id,
			cursor: page.next,
			cards: await deliver(tx, page.ids),
		},
	};
}

export function feedRoutes(db: Database, auth: ReturnType<typeof createAuth>) {
	const candidates: CandidateCache = latest();
	// Fetch only visible Profile previews without creating a feed session.
	const app = new Elysia().post(
		"/v1/cards",
		async ({ body }) => {
			const rows = await db.transaction((tx) => deliver(tx, body.ids));
			return rows.map(({ id, hook, hookHi, setup }) => ({
				id,
				hook,
				hookHi,
				setup,
			}));
		},
		{
			body: t.Object({
				ids: t.Array(slug, { minItems: 1, maxItems: 20, uniqueItems: true }),
			}),
		},
	);
	return app.post(
		"/v1/feed",
		async ({ body, request, status, set }) => {
			const started = performance.now();
			if (
				(body.mode === "book") !== Boolean(body.edition) ||
				body.genres.some((label) => !genres.some((genre) => label === genre))
			)
				return status(400, { error: "invalid_request" });
			const origin = request.headers.get("origin");
			if (origin && origin !== auth.options.baseURL)
				return status(403, { error: "origin" });
			const { response: identity, headers } = await auth.api.getSession({
				headers: request.headers,
				returnHeaders: true,
			});
			const guest =
				request.headers
					.get("cookie")
					?.match(/(?:^|;\s*)riffle_guest=([a-f0-9-]{36})(?:;|$)/)?.[1] ?? null;
			const result = await withRevision(db, (available) =>
				db.transaction((tx) =>
					feed(
						available,
						candidates,
						tx,
						body,
						identity?.user.id ?? null,
						guest,
					),
				),
			);
			if (!result) return status(409, { error: "stale_cursor" });
			const cookies = headers.getSetCookie();
			if (result.guest && !body.cursor) {
				cookies.push(
					"riffle_guest=" +
						result.guest +
						"; Path=/v1/feed; HttpOnly; SameSite=Lax; Max-Age=" +
						ttl +
						(String(auth.options.baseURL).startsWith("https:")
							? "; Secure"
							: ""),
				);
			}
			if (cookies.length) set.headers["set-cookie"] = cookies;
			set.headers["server-timing"] =
				"app;dur=" + (performance.now() - started).toFixed(2);
			return result.payload;
		},
		{
			body: input,
			mapResponse({ request, responseValue, set }) {
				set.headers.vary = "Accept-Encoding";
				if (
					!request.headers
						.get("accept-encoding")
						?.split(",")
						.some((v) => v.trim().toLowerCase() === "gzip") ||
					!responseValue ||
					typeof responseValue !== "object" ||
					!("cards" in responseValue)
				)
					return;
				return new Response(
					Bun.gzipSync(JSON.stringify(responseValue), { level: 3 }),
					{
						headers: {
							"content-encoding": "gzip",
							"content-type": "application/json",
							"cache-control": "no-store",
						},
					},
				);
			},
			response: {
				200: t.Object({
					session: uuid,
					cursor: t.Nullable(t.String()),
					cards: t.Array(card, { maxItems: 15 }),
				}),
				400: t.Object({ error: t.String() }),
				403: t.Object({ error: t.String() }),
				409: t.Object({ error: t.String() }),
			},
		},
	);
}
