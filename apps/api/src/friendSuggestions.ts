import type { Database } from "@riffle/db";
import { sql } from "drizzle-orm";
import { portrait } from "./friendsActivity";

const pageSize = 8;
export const cursorPattern =
	"^(-1|[0-9]{1,9}):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$";

type Match = { id: string; name: string; handle: string; score: number };

export async function suggestions(
	db: Database,
	owner: string,
	cursor?: string,
) {
	const [rank, id] = cursor?.split(":") ?? [];
	const score = rank === undefined ? Infinity : Number(rank);
	const after = id ? sql`id > ${id}::uuid` : sql`true`;
	// A friendship has only one row in either direction. Each accepted
	// two-hop path therefore represents exactly one mutual friend.
	// Zero-mutual candidates start at the viewer's random public ID, then
	// wrap around. Two index seeks avoid sorting the entire directory.
	const matches = (await db.execute<Match>(sql`
		with viewer as (
			select coalesce((select id from friend_profiles where user_id = ${owner}),
				'00000000-0000-0000-0000-000000000000'::uuid) as id
		), direct(id, accepted) as (
			select recipient, accepted from friendships where sender = (select id from viewer)
			union all
			select sender, accepted from friendships where recipient = (select id from viewer)
		), excluded(id) as (
			select id from direct
			union all select blocked from friend_blocks where blocker = (select id from viewer)
			union all select blocker from friend_blocks where blocked = (select id from viewer)
		), mutual as (
			select paths.id, count(*)::integer as score
			from direct d
			cross join lateral (
				select recipient as id from friendships where sender = d.id and accepted
				union all
				select sender from friendships where recipient = d.id and accepted
			) paths
			where d.accepted and paths.id <> (select id from viewer)
			group by paths.id
		), eligible as not materialized (
			select id from friend_profiles where discoverable
				and id not in (select id from excluded)
		), pool as not materialized (
			select id from eligible where id not in (select id from mutual)
		), candidates as (
			(select id, score from mutual join eligible using(id)
			 where ${rank === undefined ? sql`true` : sql`score < ${score} or (score = ${score} and ${after})`}
			 order by score desc, id limit ${pageSize + 1})
			union all
			(select id, 0 from pool where id > (select id from viewer)
			 and ${score < 0 ? sql`false` : score === 0 ? after : sql`true`}
			 order by id limit ${pageSize + 1})
			union all
			(select id, -1 from pool where id < (select id from viewer)
			 and ${score < 0 ? after : sql`true`}
			 order by id limit ${pageSize + 1})
		), page as (
			select id, score from candidates order by score desc, id limit ${pageSize + 1}
		)
		select page.id, page.score, p.handle, u.name
		from page join friend_profiles p on p.id = page.id join users u on u.id = p.user_id
		order by page.score desc, page.id
	`)) as Match[];
	const last = matches[pageSize - 1];
	return {
		readers: matches.slice(0, pageSize).map((row) => ({
			...portrait(row),
			mutual: Math.max(0, row.score),
		})),
		next: last && matches.length > pageSize ? last.score + ":" + last.id : null,
	};
}
