import { sql } from "drizzle-orm";
import type { Database } from "@riffle/db";

// The browser connects directly to Sarvam. Only a signed session gets a
// renewal ticket. Rotate it atomically even if two API instances race.
export async function issueMinute(db: Database, user?: string) {
	const token = crypto.randomUUID();
	await db.execute(
		sql`delete from pico_minutes where due<now()-interval '25 seconds'`,
	);
	await db.execute(
		sql`insert into pico_minutes(token,user_id,due) values(${token},${user ?? null},now()+interval '60 seconds')`,
	);
	return token;
}

export async function claimMinute(
	db: Database,
	user: string | undefined,
	token: string,
) {
	const next = crypto.randomUUID();
	// Keep the original cadence. Allow time for socket setup on the first call.
	const rows =
		await db.execute(sql`update pico_minutes set token=${next},due=due+interval '60 seconds'
 where token=${token} and user_id is not distinct from ${user ?? null}::text
 and now() between due-interval '8 seconds' and due+interval '25 seconds'
 returning token`);
	return rows.length === 1 ? next : undefined;
}
