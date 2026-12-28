import { and, eq, exists, inArray, isNull, or, sql } from "drizzle-orm";
import { type Database, tables } from "@riffle/db";
import { eligible } from "./directory";
import {
	calendar,
	portrait,
	reading,
	sharedDays,
	type Activity,
	type BookActivity,
	type Sharing,
} from "./friendsActivity";

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
const {
	friendProfiles: profiles,
	friendships,
	friendLogs,
	friendBlocks,
	user,
} = tables;
export type Profile = typeof profiles.$inferSelect;
type Calendar = ReturnType<typeof calendar>;

export const identity = {
	id: profiles.id,
	handle: profiles.handle,
	name: user.name,
};

function sharing({ time, books, leaderboard, reminders }: Sharing) {
	return { time, books, leaderboard, reminders };
}

// The reader projection already merges guest activity and deduplicates synced
// intervals. Read only its daily totals and published catalog metadata.
async function activities(tx: Tx, ids: string[]) {
	const result = new Map<string, Activity>();
	for (const id of ids) result.set(id, { books: [], logs: [] });
	const { books, readers, editions, ideas, manifests } = tables;
	const published = tx
		.select({ id: editions.id })
		.from(editions)
		.innerJoin(ideas, eq(ideas.editionId, editions.id))
		.leftJoin(manifests, eq(manifests.editionId, editions.id))
		.where(
			and(
				eq(editions.bookId, books.id),
				eq(editions.published, true),
				eq(ideas.published, true),
				or(isNull(manifests.editionId), eligible),
			),
		);
	const rows = await tx
		.select({
			id: profiles.id,
			title: books.title,
			author: books.author,
			genre: books.genre,
			days: sql<BookActivity["days"]>`entry->'days'`,
			completed: sql<number | null>`(entry->>'completed')::float8`,
			at: sql<number>`coalesce(entry->>'readAt', entry->'volume'->>'at', entry->>'at')::float8`,
		})
		.from(profiles)
		.innerJoin(readers, eq(readers.userId, profiles.userId))
		.innerJoin(
			sql`lateral jsonb_each(${readers.data}->'history') as history(book_id, entry)`,
			sql`true`,
		)
		.innerJoin(books, eq(books.id, sql`history.book_id`))
		.where(and(inArray(profiles.id, ids), exists(published)));
	for (const book of rows) result.get(book.id)?.books.push(book);
	const logs = await tx
		.select()
		.from(friendLogs)
		.where(inArray(friendLogs.profileId, ids));
	for (const log of logs) result.get(log.profileId)?.logs.push(log);
	return (id: string): Activity => result.get(id) ?? { books: [], logs: [] };
}

export async function needsReminder(
	tx: Tx,
	from: Profile,
	to: Profile,
	goal: number,
	today: Calendar,
) {
	if (!goal || !to.reminders) return false;
	const activity = await activities(tx, [from.id, to.id]);
	const reader = (p: Profile) =>
		reading({ ...p, name: "" }, activity(p.id), today, sharing(p));
	const target = reader(to);
	return (
		!target.days[today.todayIndex] && sharedDays(reader(from), target) < goal
	);
}

export async function snapshot(tx: Tx, viewer: Profile, now: number) {
	const today = calendar(now, viewer.offsetMinutes);
	const { date, todayIndex } = today;
	const links = await tx
		.select({
			link: friendships,
			person: {
				...identity,
				offsetMinutes: profiles.offsetMinutes,
				time: profiles.time,
				books: profiles.books,
				leaderboard: profiles.leaderboard,
				reminders: profiles.reminders,
			},
		})
		.from(friendships)
		.innerJoin(
			profiles,
			or(
				and(
					eq(friendships.sender, viewer.id),
					eq(friendships.recipient, profiles.id),
				),
				and(
					eq(friendships.recipient, viewer.id),
					eq(friendships.sender, profiles.id),
				),
			),
		)
		.innerJoin(user, eq(profiles.userId, user.id))
		.orderBy(profiles.handle);
	const blocked = await tx
		.select(identity)
		.from(friendBlocks)
		.innerJoin(profiles, eq(friendBlocks.blocked, profiles.id))
		.innerJoin(user, eq(profiles.userId, user.id))
		.where(eq(friendBlocks.blocker, viewer.id))
		.orderBy(profiles.handle);
	const friends = links
		.filter(({ link }) => link.accepted)
		.map(({ person }) => person.id);
	const activity = await activities(tx, [viewer.id, ...friends]);
	const mine = activity(viewer.id);
	const me = reading(
		{ ...viewer, name: "You" },
		mine,
		today,
		sharing(viewer),
		true,
	);
	const earned = new Set(viewer.earned);
	if (
		mine.logs.some((log) => log.day <= date) ||
		me.current ||
		me.finished.length
	)
		earned.add("dawn");
	if (me.finished.length >= 3) earned.add("stack");
	const journal = {
		sharing: me.sharing,
		todayMinutes: mine.logs.find((log) => log.day === date)?.minutes ?? 0,
		friends,
		blocked: blocked.map((person) => person.id),
		outgoing: [] as string[],
		incoming: [] as string[],
		referred: [] as string[],
		cheered: [] as string[],
		reminded: [] as string[],
		cheersReceived: [] as string[],
		remindersReceived: [] as string[],
		goals: {} as Record<string, number>,
		earned: viewer.earned,
	};
	const readers = links.map(({ link, person }) => {
		const sender = link.sender === viewer.id;
		const id = person.id;
		if (!link.accepted) {
			(sender ? journal.outgoing : journal.incoming).push(id);
			return portrait(person);
		}
		const reader = reading(person, activity(id), today, sharing(person));
		const count = sharedDays(me, reader);
		if (count >= 3) earned.add("sprout");
		if (link.goal) {
			journal.goals[id] = link.goal;
			if (count >= link.goal) earned.add("cup");
		}
		if (link.invited && sender) {
			journal.referred.push(id);
			earned.add("letter");
		}
		const partnerDate = calendar(now, person.offsetMinutes).date;
		if ((sender ? link.senderCheer : link.recipientCheer) === partnerDate) {
			journal.cheered.push(id);
			earned.add("cheer");
		}
		if ((sender ? link.recipientCheer : link.senderCheer) === date)
			journal.cheersReceived.push(id);
		if (
			link.goal &&
			person.reminders &&
			(sender ? link.senderReminder : link.recipientReminder) === partnerDate
		)
			journal.reminded.push(id);
		if (
			link.goal &&
			viewer.reminders &&
			!me.days[todayIndex] &&
			count < link.goal &&
			(sender ? link.recipientReminder : link.senderReminder) === date
		)
			journal.remindersReceived.push(id);
		return reader;
	});
	if (earned.size !== viewer.earned.length) {
		journal.earned = [...earned];
		await tx
			.update(profiles)
			.set({ earned: journal.earned })
			.where(eq(profiles.id, viewer.id));
	}
	return {
		journal,
		me,
		readers: [...readers, ...blocked.map(portrait)],
		date,
		todayIndex,
		inviteCode: viewer.inviteCode,
	};
}
