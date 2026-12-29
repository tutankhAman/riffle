import type { Suggestion } from "@riffle/core/weekly";
import {
	foreignKey,
	boolean,
	check,
	index,
	integer,
	customType,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { ReaderData } from "@riffle/core/library";

// Bun SQL encodes a string bound directly to jsonb as a JSON string.
// Cast through text so PostgreSQL parses the serialized document exactly once.
const jsonb = customType<{ data: unknown }>({
	dataType: () => "jsonb",
	toDriver: (value) => sql`${JSON.stringify(value)}::text::jsonb`,
});
const date = (name: string) => timestamp(name, { withTimezone: true });
const timestamps = () => ({
	createdAt: date("created_at").notNull().defaultNow(),
	updatedAt: date("updated_at")
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date()),
});
export const user = pgTable("users", {
	id: text().primaryKey(),
	name: text().notNull(),
	email: text().notNull().unique(),
	emailVerified: boolean("email_verified").notNull().default(false),
	image: text(),
	...timestamps(),
});
const owner = () =>
	text("user_id")
		.notNull()
		.references(() => user.id, { onDelete: "cascade" });
export const session = pgTable(
	"sessions",
	{
		id: text().primaryKey(),
		token: text().notNull().unique(),
		userId: owner(),
		expiresAt: date("expires_at").notNull(),
		ipAddress: text("ip_address"),
		userAgent: text("user_agent"),
		...timestamps(),
	},
	(t) => [index().on(t.userId)],
);
export const account = pgTable(
	"accounts",
	{
		id: text().primaryKey(),
		userId: owner(),
		accountId: text("account_id").notNull(),
		providerId: text("provider_id").notNull(),
		accessToken: text("access_token"),
		refreshToken: text("refresh_token"),
		idToken: text("id_token"),
		accessTokenExpiresAt: date("access_token_expires_at"),
		refreshTokenExpiresAt: date("refresh_token_expires_at"),
		scope: text(),
		password: text(),
		...timestamps(),
	},
	(t) => [index().on(t.userId), uniqueIndex().on(t.providerId, t.accountId)],
);
export const verification = pgTable(
	"verifications",
	{
		id: text().primaryKey(),
		identifier: text().notNull(),
		value: text().notNull(),
		expiresAt: date("expires_at").notNull(),
		...timestamps(),
	},
	(t) => [index().on(t.identifier)],
);
export const books = pgTable("books", {
	id: text().primaryKey(),
	title: text().notNull(),
	author: text().notNull(),
	cover: text().notNull(),
	genre: text().notNull(),
});
export const editions = pgTable(
	"editions",
	{
		id: text().primaryKey(),
		bookId: text("book_id")
			.notNull()
			.references(() => books.id),
		version: integer().notNull(),
		depth: text({ enum: ["complete", "excerpt", "retelling"] }).notNull(),
		original: boolean().notNull(),
		published: boolean().notNull().default(false),
	},
	(t) => [
		uniqueIndex().on(t.bookId, t.version),
		check(
			"valid_depth",
			sql`${t.depth} in ('complete','excerpt','retelling') and (${t.depth} <> 'retelling' or not ${t.original})`,
		),
	],
);
export const ideas = pgTable(
	"ideas",
	{
		id: text().primaryKey(),
		editionId: text("edition_id")
			.notNull()
			.references(() => editions.id),
		ordinal: integer().notNull(),
		chapter: text(),
		hook: text().notNull(),
		hookHi: text("hook_hi").notNull(),
		paragraphs: jsonb().$type<string[]>().notNull(),
		paragraphsHi: jsonb("paragraphs_hi").$type<string[]>().notNull(),
		published: boolean().notNull().default(false),
	},
	(t) => [
		uniqueIndex().on(t.editionId, t.ordinal),
		uniqueIndex().on(t.id, t.editionId),
		check(
			"aligned_blocks",
			sql`jsonb_array_length(${t.paragraphs})>0 and jsonb_array_length(${t.paragraphsHi}) in (0,jsonb_array_length(${t.paragraphs}))`,
		),
	],
);
export type Anchors = Record<
	string,
	{ id: string; paragraph: number; at: number }
>;
export const readers = pgTable(
	"readers",
	{
		userId: owner().primaryKey(),
		revision: integer().notNull().default(0),
		epoch: integer().notNull().default(0),
		data: jsonb().$type<ReaderData>().notNull(),
		positions: jsonb().$type<Anchors>().notNull().default({}),
		modes: jsonb().$type<Anchors>().notNull().default({}),
	},
	(t) => [check("valid_versions", sql`${t.revision}>=0 and ${t.epoch}>=0`)],
);
export const weeklyChoices = pgTable(
	"weekly_choices",
	{
		userId: owner().primaryKey(),
		offsetMinutes: integer("offset_minutes").notNull(),
		// A null schedule records an explicit Cowork opt-out.
		nextAt: date("next_at").defaultNow(),
		week: text(),
		job: text().unique(),
		expires: date("expires"),
		candidates: jsonb().$type<Record<string, Omit<Suggestion, "reason">>>(),
		choice: jsonb().$type<Suggestion>(),
	},
	(t) => [
		index("weekly_choices_next_at").on(t.nextAt),
		check(
			"weekly_choices_offset_minutes_check",
			sql`${t.offsetMinutes} between -840 and 720`,
		),
	],
);
export const receipts = pgTable(
	"receipts",
	{
		userId: owner(),
		id: text().notNull(),
		kind: text().notNull(),
		bookId: text("book_id").references(() => books.id),
		createdAt: date("created_at").notNull().defaultNow(),
	},
	(t) => [
		primaryKey({ columns: [t.userId, t.id] }),
		index().on(t.userId, t.bookId),
	],
);
export const reports = pgTable(
	"reports",
	{
		id: text().primaryKey(),
		userId: owner(),
		ideaId: text("idea_id")
			.notNull()
			.references(() => ideas.id),
		paragraph: integer().notNull(),
		reason: text().notNull(),
		createdAt: date("created_at").notNull().defaultNow(),
	},
	(t) => [
		check("positive_paragraph", sql`${t.paragraph}>0`),
		index().on(t.userId, t.createdAt),
	],
);

const multirange = customType<{ data: string }>({
	dataType: () => "int8multirange",
});
export const activityWindows = pgTable(
	"activity_windows",
	{
		userId: owner(),
		bookId: text("book_id")
			.notNull()
			.references(() => books.id),
		day: text().notNull(),
		spans: multirange().notNull(),
	},
	(t) => [primaryKey({ columns: [t.userId, t.bookId, t.day] })],
);

type Edition = import("@riffle/core/edition").Edition;
export const manifests = pgTable("catalog_manifests", {
	editionId: text("edition_id")
		.primaryKey()
		.references(() => editions.id),
	metadata: jsonb().$type<Omit<Edition, "blocks" | "ideas">>().notNull(),
});
export const segments = pgTable(
	"source_segments",
	{
		editionId: text("edition_id")
			.notNull()
			.references(() => manifests.editionId),
		ordinal: integer().notNull(),
		id: text().notNull(),
		chapter: text().notNull(),
		page: integer(),
		content: text().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.editionId, t.ordinal] }),
		uniqueIndex().on(t.editionId, t.id),
	],
);
export const supports = pgTable(
	"idea_support",
	{
		ideaId: text("idea_id").primaryKey(),
		editionId: text("edition_id").notNull(),
		ordinal: integer().notNull(),
		start: integer().notNull(),
		end: integer().notNull(),
		topic: text().notNull(),
		reveal: text().notNull(),
		prompt: text().notNull(),
		answer: text().notNull(),
	},
	(t) => [
		foreignKey({
			columns: [t.ideaId, t.editionId],
			foreignColumns: [ideas.id, ideas.editionId],
		}),
		foreignKey({
			columns: [t.editionId, t.ordinal],
			foreignColumns: [segments.editionId, segments.ordinal],
		}),
		check("valid_span", sql`${t.start}>=0 and ${t.end}>${t.start}`),
		index().on(t.topic),
	],
);
export const jobs = pgTable(
	"processing_jobs",
	{
		id: text().primaryKey(),
		kind: text({ enum: ["parse", "analyze", "flux"] }).notNull(),
		editionId: text("edition_id").notNull(),
		input: text().notNull(),
		status: text({ enum: ["queued", "running", "ready", "dead", "withdrawn"] })
			.notNull()
			.default("queued"),
		attempts: integer().notNull().default(0),
		lease: text(),
		available: date("available").notNull().defaultNow(),
		output: text(),
		error: text(),
		...timestamps(),
	},
	(t) => [
		index().on(t.status, t.available),
		index().on(t.editionId),
		check("job_lease", sql`(${t.status}='running')=(${t.lease} is not null)`),
	],
);
export const outbox = pgTable(
	"processing_outbox",
	{
		id: text()
			.primaryKey()
			.references(() => jobs.id),
		due: date("due").notNull().defaultNow(),
	},
	(t) => [index().on(t.due)],
);
export const synthesis = pgTable("synthesis_calls", {
	id: text().primaryKey(),
	jobId: text("job_id")
		.notNull()
		.references(() => jobs.id),
	ideaId: text("idea_id")
		.notNull()
		.references(() => ideas.id),
	locale: text({ enum: ["en", "hi"] }).notNull(),
	provider: text().notNull(),
	characters: integer().notNull(),
	createdAt: date("created_at").notNull().defaultNow(),
});

export const feedSessions = pgTable(
	"feed_sessions",
	{
		id: text().primaryKey(),
		start: text().notNull().unique(),
		userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
		guest: text(),
		editionId: text("edition_id"),
		pages: jsonb()
			.$type<{ request: string; ids: string[]; next: string | null }[]>()
			.notNull()
			.default([]),
		balance: jsonb().$type<Record<string, number>>().notNull().default({}),
		expires: date("expires_at").notNull(),
	},
	(t) => [
		index().on(t.expires),
		index().on(t.userId),
		check("feed_owner", sql`(${t.userId} is null)<>(${t.guest} is null)`),
	],
);

export const narrationAssets = pgTable(
	"narration_assets",
	{
		key: text().primaryKey(),
		editionId: text("edition_id")
			.notNull()
			.references(() => editions.id),
		reservedUntil: date("reserved_until").notNull(),
	},
	(t) => [index().on(t.editionId)],
);

export const imports = pgTable(
	"private_books",
	{
		id: text().primaryKey(),
		userId: owner(),
		title: text().notNull(),
		format: text().notNull(),
		digest: text().notNull(),
		original: text().notNull(),
		autoCards: boolean("auto_cards").default(false).notNull(),
		stage: text().notNull(),
		blocks: jsonb("blocks"),
		details: jsonb("details").$type<import("@riffle/core/imports").Details>(),
		cards: jsonb("cards").$type<import("@riffle/core/imports").CardSet>(),
		generation: text("generation"),
		lease: date("lease"),
		updated: date("updated").defaultNow().notNull(),
	},
	(t) => [uniqueIndex().on(t.userId, t.digest)],
);
export const recordings = pgTable(
	"private_recordings",
	{
		key: text().primaryKey(),
		book: text()
			.notNull()
			.references(() => imports.id, { onDelete: "cascade" }),
		audio: text().notNull(),
	},
	(t) => [index().on(t.book)],
);

export const translations = pgTable(
	"translations",
	{
		key: text().primaryKey(),
		book: text().references(() => imports.id, { onDelete: "cascade" }),
		edition: text().references(() => editions.id, { onDelete: "cascade" }),
		content: jsonb("content").$type<Record<string, string>>().notNull(),
	},
	(t) => [index().on(t.book), index().on(t.edition)],
);

export const picoMinutes = pgTable(
	"pico_minutes",
	{
		token: text().primaryKey(),
		userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
		due: date("due").notNull(),
	},
	(t) => [index("pico_minutes_due").on(t.due)],
);

export const voiceDemos = pgTable(
	"voice_demos",
	{
		speaker: text().notNull(),
		locale: text().notNull(),
		audio: text().notNull(),
	},
	(t) => [primaryKey({ columns: [t.speaker, t.locale] })],
);

export type FriendStamp =
	"dawn" | "stack" | "sprout" | "cheer" | "letter" | "cup";
export const friendProfiles = pgTable(
	"friend_profiles",
	{
		id: uuid().primaryKey().defaultRandom(),
		userId: owner().unique(),
		handle: text().notNull().unique(),
		discoverable: boolean().notNull().default(false),
		inviteCode: uuid("invite_code").notNull().unique().defaultRandom(),
		offsetMinutes: integer("offset_minutes").notNull().default(0),
		time: boolean().notNull().default(false),
		books: boolean().notNull().default(false),
		reminders: boolean().notNull().default(false),
		leaderboard: boolean().notNull().default(true),
		earned: jsonb().$type<FriendStamp[]>().notNull().default([]),
	},
	(t) => [check("friend_offset", sql`${t.offsetMinutes} between -840 and 720`)],
);
const friend = (name: string) =>
	uuid(name)
		.notNull()
		.references(() => friendProfiles.id, { onDelete: "cascade" });

export const friendships = pgTable(
	"friendships",
	{
		sender: friend("sender"),
		recipient: friend("recipient"),
		accepted: boolean().notNull().default(false),
		invited: boolean().notNull().default(false),
		goal: integer().notNull().default(0),
		senderCheer: text("sender_cheer"),
		recipientCheer: text("recipient_cheer"),
		senderReminder: text("sender_reminder"),
		recipientReminder: text("recipient_reminder"),
	},
	(t) => [
		primaryKey({ columns: [t.sender, t.recipient] }),
		index("friendships_recipient").on(t.recipient),
		uniqueIndex("friendships_pair").on(
			sql`least(${t.sender}, ${t.recipient})`,
			sql`greatest(${t.sender}, ${t.recipient})`,
		),
		check("friend_pair", sql`${t.sender} <> ${t.recipient}`),
		check("friend_goal", sql`${t.goal} between 0 and 7`),
	],
);

export const friendBlocks = pgTable(
	"friend_blocks",
	{ blocker: friend("blocker"), blocked: friend("blocked") },
	(t) => [
		primaryKey({ columns: [t.blocker, t.blocked] }),
		index("friend_blocks_blocked").on(t.blocked),
		check("friend_block_pair", sql`${t.blocker} <> ${t.blocked}`),
	],
);

export const friendLogs = pgTable(
	"friend_logs",
	{
		profileId: friend("profile_id"),
		day: text().notNull(),
		minutes: integer().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.profileId, t.day] }),
		check("friend_minutes", sql`${t.minutes} between 1 and 1440`),
	],
);
