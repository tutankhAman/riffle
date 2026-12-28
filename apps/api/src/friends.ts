import { username, validUsername } from "@riffle/core/username";
import { Elysia, t } from "elysia";
import {
	and,
	sql,
	eq,
	isNull,
	or,
	type SQL,
	type SQLWrapper,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { tables, type Database } from "@riffle/db";
import type { createAuth } from "@riffle/auth/server";
import { cursorPattern, suggestions } from "./friendSuggestions";
import { calendar, displayName, portrait } from "./friendsActivity";
import {
	identity,
	needsReminder,
	snapshot,
	type Profile,
	type Tx,
} from "./friendsJournal";

const {
	friendProfiles: profiles,
	friendships: links,
	friendBlocks: blocks,
	friendLogs: logs,
	user,
} = tables;
const uuid = t.String({ format: "uuid" });
const query = t.Object({
	offsetMinutes: t.Optional(t.Integer({ minimum: -840, maximum: 720 })),
});
const strict = { additionalProperties: false };
const command = t.Union([
	t.Object({ type: t.Literal("rotate") }, strict),
	t.Object(
		{
			type: t.Literal("log"),
			minutes: t.Integer({ minimum: 0, maximum: 1440 }),
		},
		strict,
	),
	t.Object(
		{
			type: t.Literal("goal"),
			id: uuid,
			days: t.Integer({ minimum: 0, maximum: 7 }),
		},
		strict,
	),
	t.Object(
		{
			type: t.Literal("share"),
			field: t.Union([
				t.Literal("time"),
				t.Literal("books"),
				t.Literal("leaderboard"),
				t.Literal("reminders"),
			]),
			enabled: t.Boolean(),
		},
		strict,
	),
	t.Object(
		{
			type: t.Union([
				t.Literal("request"),
				t.Literal("accept"),
				t.Literal("cancel"),
				t.Literal("decline"),
				t.Literal("remove"),
				t.Literal("block"),
				t.Literal("unblock"),
				t.Literal("cheer"),
				t.Literal("remind"),
				t.Literal("join"),
			]),
			id: uuid,
		},
		strict,
	),
]);
type Action = typeof command.static;
type Account = { id: string; name: string };

const blocked = (a: string | SQLWrapper, b: string | SQLWrapper) =>
	or(
		and(eq(blocks.blocker, a), eq(blocks.blocked, b)),
		and(eq(blocks.blocker, b), eq(blocks.blocked, a)),
	);

async function lookup(db: Database, owner: string, filter: SQL) {
	const viewer = alias(profiles, "viewer");
	const [match] = await db
		.select({ ...identity, userId: profiles.userId })
		.from(profiles)
		.innerJoin(user, eq(user.id, profiles.userId))
		.leftJoin(viewer, eq(viewer.userId, owner))
		.leftJoin(blocks, blocked(viewer.id, profiles.id))
		.where(and(filter, isNull(blocks.blocker)));
	if (!match) return null;
	const reader = portrait(match);
	if (match.userId === owner) reader.id = "you";
	return reader;
}

async function updateFriendship(
	tx: Tx,
	me: Profile,
	other: Profile,
	action: Extract<Action, { id: string }>,
	now: number,
): Promise<"missing" | "conflict" | undefined> {
	const a = me.id;
	const b = other.id;
	const pair = or(
		and(eq(links.sender, a), eq(links.recipient, b)),
		and(eq(links.sender, b), eq(links.recipient, a)),
	);
	const { type } = action;
	if (type === "unblock") {
		await tx
			.delete(blocks)
			.where(and(eq(blocks.blocker, a), eq(blocks.blocked, b)));
		return;
	}
	if (type === "block") {
		await tx.delete(links).where(pair);
		await tx
			.insert(blocks)
			.values({ blocker: a, blocked: b })
			.onConflictDoNothing();
		return;
	}
	const [block] = await tx.select().from(blocks).where(blocked(a, b)).limit(1);
	if (block) return "missing";
	const [link] = await tx.select().from(links).where(pair);
	const sender = link?.sender === a;
	if (type === "join") {
		if (link?.accepted) return "conflict";
		if (link) await tx.delete(links).where(pair);
		await tx
			.insert(links)
			.values({ sender: b, recipient: a, accepted: true, invited: true });
		const earned = new Set(other.earned);
		earned.add("letter");
		await tx
			.update(profiles)
			.set({ inviteCode: crypto.randomUUID(), earned: [...earned] })
			.where(eq(profiles.id, b));
		return;
	}
	if (type === "request") {
		if (link) return "conflict";
		await tx.insert(links).values({ sender: a, recipient: b });
		return;
	}
	if (!link) return "conflict";
	if (type === "accept") {
		if (link.accepted || sender) return "conflict";
		await tx.update(links).set({ accepted: true }).where(pair);
		return;
	}
	if (type === "decline" || type === "cancel" || type === "remove") {
		if (
			type === "remove"
				? !link.accepted
				: link.accepted || sender !== (type === "cancel")
		)
			return "conflict";
		await tx.delete(links).where(pair);
		return;
	}
	if (!link.accepted) return "conflict";
	// Scope both signals to the recipient's local day, independent of the
	// sender's device offset. A reminder is only useful until they read.
	const today = calendar(now, other.offsetMinutes);
	if (type === "goal")
		await tx.update(links).set({ goal: action.days }).where(pair);
	if (type === "cheer") {
		const field = sender ? "senderCheer" : "recipientCheer";
		await tx
			.update(links)
			.set({ [field]: link[field] === today.date ? null : today.date })
			.where(pair);
	}
	if (type === "remind") {
		const field = sender ? "senderReminder" : "recipientReminder";
		if (
			link[field] === today.date ||
			!(await needsReminder(tx, me, other, link.goal, today))
		)
			return "conflict";
		await tx
			.update(links)
			.set({ [field]: today.date })
			.where(pair);
	}
}

function journal(
	db: Database,
	account: Account,
	offset: number | undefined,
	action?: Action,
) {
	return db.transaction(async (tx) => {
		const now = Date.now();
		const target =
			action && "id" in action
				? eq(
						action.type === "join" ? profiles.inviteCode : profiles.id,
						action.id,
					)
				: undefined;
		// Lock both profiles in the same order for concurrent requests, invite
		// redemptions and blocks. Every pair change requires both locks.
		const lock = () =>
			tx
				.select()
				.from(profiles)
				.where(or(eq(profiles.userId, account.id), target))
				.orderBy(profiles.id)
				.for("update");
		let locked = await lock();
		let viewer = locked.find((row) => row.userId === account.id);
		if (!viewer) {
			const stem =
				displayName(account.name)
					.toLowerCase()
					.replace(/[^a-z0-9]/g, "")
					.slice(0, 16) || "reader";
			const handle =
				stem + "-" + crypto.randomUUID().replaceAll("-", "").slice(0, 10);
			await tx
				.insert(profiles)
				.values({ userId: account.id, handle, offsetMinutes: offset ?? 0 })
				.onConflictDoNothing({ target: profiles.userId });
			locked = await lock();
			viewer = locked.find((row) => row.userId === account.id);
		}
		if (!viewer) throw new Error("Reader profile unavailable");
		if (offset !== undefined && viewer.offsetMinutes !== offset) {
			viewer.offsetMinutes = offset;
			await tx
				.update(profiles)
				.set({ offsetMinutes: offset })
				.where(eq(profiles.id, viewer.id));
		}
		if (action && "id" in action) {
			const partner = locked.find((row) => row.userId !== account.id);
			if (!partner) return "missing" as const;
			const error = await updateFriendship(tx, viewer, partner, action, now);
			if (error) return error;
		}
		if (action?.type === "log") {
			const day = calendar(now, viewer.offsetMinutes).date;
			const { minutes } = action;
			if (minutes)
				await tx
					.insert(logs)
					.values({ profileId: viewer.id, day, minutes })
					.onConflictDoUpdate({
						target: [logs.profileId, logs.day],
						set: { minutes },
					});
			else
				await tx
					.delete(logs)
					.where(and(eq(logs.profileId, viewer.id), eq(logs.day, day)));
		}
		if (action?.type === "share") {
			viewer[action.field] = action.enabled;
			await tx
				.update(profiles)
				.set({ [action.field]: action.enabled })
				.where(eq(profiles.id, viewer.id));
		}
		if (action?.type === "rotate") {
			viewer.inviteCode = crypto.randomUUID();
			await tx
				.update(profiles)
				.set({ inviteCode: viewer.inviteCode })
				.where(eq(profiles.id, viewer.id));
		}
		return snapshot(tx, viewer, now);
	});
}

export function friendsRoutes(
	db: Database,
	auth: ReturnType<typeof createAuth>,
	origin: string,
) {
	return new Elysia({ prefix: "/v1/me" })
		.resolve(async ({ request, status, set }) => {
			if (request.method !== "GET" && request.headers.get("origin") !== origin)
				return status(403, { error: "origin" });
			const { response, headers } = await auth.api.getSession({
				headers: request.headers,
				returnHeaders: true,
			});
			const cookies = headers.getSetCookie();
			if (cookies.length) set.headers["set-cookie"] = cookies;
			if (!response) return status(401, { error: "unauthorized" });
			if (request.headers.get("x-riffle-owner") !== response.user.id)
				return status(403, { error: "owner" });
			return { account: response.user };
		})
		.get("/friends/summary", async ({ account, set }) => {
			// Opening Profile must not enroll someone in Friends or load their social feed.
			set.headers["cache-control"] = "private, no-store";
			const [row] = await db
				.select({
					id: profiles.id,
					handle: profiles.handle,
					discoverable: profiles.discoverable,
					count: sql<number>`count(*) filter (where ${links.accepted})`.mapWith(
						Number,
					),
					incoming:
						sql<number>`count(*) filter (where not ${links.accepted} and ${links.recipient} = ${profiles.id})`.mapWith(
							Number,
						),
				})
				.from(profiles)
				.leftJoin(
					links,
					or(eq(links.sender, profiles.id), eq(links.recipient, profiles.id)),
				)
				.where(eq(profiles.userId, account.id))
				.groupBy(profiles.id, profiles.handle);
			if (!row) return { profile: null };
			return {
				profile: {
					handle: row.handle,
					discoverable: row.discoverable,
					count: row.count,
					incoming: row.incoming,
					avatar: portrait({ ...row, name: account.name }).avatar,
				},
			};
		})
		.get(
			"/friends",
			({ account, query }) => journal(db, account, query.offsetMinutes),
			{ query },
		)
		.post(
			"/friends",
			async ({ account, query, body, status }) => {
				const result = await journal(db, account, query.offsetMinutes, body);
				if (result === "missing") return status(404, { error: result });
				if (result === "conflict") return status(409, { error: result });
				return result;
			},
			{ query, body: command },
		)
		.get(
			"/friends/suggestions",
			({ account, query, set }) => {
				set.headers["cache-control"] = "private, no-store";
				return suggestions(db, account.id, query.cursor);
			},
			{
				query: t.Object({
					cursor: t.Optional(
						t.String({ pattern: cursorPattern, maxLength: 46 }),
					),
				}),
			},
		)
		.get(
			"/friends/search",
			async ({ account, query }) => {
				const handle = username(query.q);
				const person = validUsername.test(handle)
					? await lookup(db, account.id, eq(profiles.handle, handle))
					: null;
				return { readers: person && person.id !== "you" ? [person] : [] };
			},
			{ query: t.Object({ q: t.String({ maxLength: 64 }) }) },
		)
		.get(
			"/friends/invite/:code",
			async ({ account, params }) => ({
				reader: await lookup(
					db,
					account.id,
					eq(profiles.inviteCode, params.code),
				),
			}),
			{ params: t.Object({ code: uuid }) },
		);
}
