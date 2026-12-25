import { eligible } from "./directory";
import { withSetup } from "./openings";
import { Elysia, t } from "elysia";
import { and, eq, asc, inArray, sql, gt } from "drizzle-orm";
import { tables, type Database } from "@riffle/db";
import { displayGenre, genres, empty } from "@riffle/core/library";
import { rankPage, type Profile } from "@riffle/core/ranking";
import type { createAuth } from "@riffle/auth/server";
import { digest } from "@riffle/core/edition";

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
const maxPages = 64;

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

async function selectPage(
	tx: Tx,
	state: typeof sessions.$inferSelect,
	body: RequestBody,
) {
	const prior = state.pages.flatMap((page) => page.ids);
	const pool = await tx
		.select({
			id: ideas.id,
			book: books.id,
			author: books.author,
			genre: books.genre,
			topic: supports.topic,
		})
		.from(ideas)
		.innerJoin(editions, eq(ideas.editionId, editions.id))
		.innerJoin(manifests, eq(manifests.editionId, editions.id))
		.innerJoin(books, eq(editions.bookId, books.id))
		.innerJoin(supports, eq(supports.ideaId, ideas.id))
		.where(
			and(
				eligible,
				state.editionId ? eq(editions.id, state.editionId) : undefined,
			),
		)
		.orderBy(
			asc(editions.id),
			asc(supports.ordinal),
			asc(supports.start),
			asc(ideas.ordinal),
		)
		.limit(maxPages * 15);
	const used = new Set(prior);
	const remaining = pool.filter((r) => !used.has(r.id));
	let ids: string[];
	let balance = state.balance;
	if (state.editionId) ids = remaining.slice(0, 15).map((r) => r.id);
	else {
		const profile = await loadProfile(tx, state.userId, body);
		const page = rankPage(
			pool.map((r) => ({ ...r, genre: displayGenre(r.genre) })),
			profile,
			Date.now(),
			prior,
			balance,
		);
		ids = page.picks.map((p) => p.id);
		balance = page.balance;
	}
	const next =
		ids.length < remaining.length && state.pages.length + 1 < maxPages
			? state.id + "." + crypto.randomUUID()
			: null;
	const page = { ids, next, request: body.requestId };
	await tx
		.update(sessions)
		.set({ pages: [...state.pages, page], balance })
		.where(eq(sessions.id, state.id));
	return page;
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
	tx: Tx,
	body: RequestBody,
	userId: string | null,
	guest: string | null,
) {
	const start = digest([userId, body.requestId]);
	const editionId = body.edition ?? null;
	const cursor = body.cursor;
	if (!cursor) {
		// Bound reclamation work per new session. Never lock a session currently serving another request.
		await tx.execute(sql`delete from feed_sessions where id in (
   select id from feed_sessions where expires_at<=now() order by expires_at limit 32 for update skip locked
  )`);
		await tx
			.insert(sessions)
			.values({
				id: crypto.randomUUID(),
				start,
				userId,
				guest: userId ? null : (guest ?? crypto.randomUUID()),
				editionId,
				expires: new Date(Date.now() + ttl * 1000),
			})
			.onConflictDoNothing();
	}
	const [session] = await tx
		.select()
		.from(sessions)
		.where(
			and(
				cursor
					? eq(sessions.id, cursor.slice(0, 36))
					: eq(sessions.start, start),
				gt(sessions.expires, sql`now()`),
			),
		)
		.for("update");
	if (!session || session.userId !== userId || session.editionId !== editionId)
		return;
	if (!userId && (cursor || guest) && session.guest !== guest) return;
	const pos = cursor
		? session.pages.findIndex((p) => p.next === cursor) + 1
		: 0;
	if (cursor && !pos) return;
	const original = session.pages.findIndex((p) => p.request === body.requestId);
	if (original !== -1 && original !== pos) return;
	const page = session.pages[pos] ?? (await selectPage(tx, session, body));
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
	return new Elysia().post(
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
			const result = await db.transaction((tx) =>
				feed(tx, body, identity?.user.id ?? null, guest),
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
