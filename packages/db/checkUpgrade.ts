import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import journal from "./migrations/meta/_journal.json";
import { connect } from "./src";

const history = process.argv[2];
const url = new URL(process.env.DATABASE_URL!);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/upgrade_" + history + "_test");
const db = connect(url.href, 1);
const sql = db.$client;
const migrationsFolder = import.meta.dir + "/migrations";
const temp = mkdtempSync(tmpdir() + "/riffle-upgrade-");
async function check() {
	if (history !== "fresh" && process.argv[3] !== "upgrade") {
		const through =
			history === "production" ? 12 : history === "friends" ? 17 : 18;
		cpSync(migrationsFolder, temp, { recursive: true });
		writeFileSync(
			temp + "/meta/_journal.json",
			JSON.stringify({
				...journal,
				entries: journal.entries.filter(
					(entry) => entry.idx <= through && ![13, 14].includes(entry.idx),
				),
			}),
		);
		await migrate(db, { migrationsFolder: temp });
		await sql`INSERT INTO users(id,name,email) VALUES ('reader','Reader','reader@example.test')`;
		await sql`INSERT INTO private_books(id,user_id,title,format,digest,original,stage,blocks)
    VALUES ('draft','reader','Draft','pdf','hash','local','review','[{"text":"Keep me"}]')`;
		if (history === "production") {
			await sql`ALTER TABLE private_books ADD COLUMN auto_cards boolean NOT NULL DEFAULT false`;
			await sql`UPDATE private_books SET auto_cards=true`;
			await sql`INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('prior',1798400003500)`;
		}
	}
	if (process.argv[3] === "prepare") return;
	for (let run = 0; run < 2; run++) {
		await migrate(db, { migrationsFolder });

		await sql`SELECT discoverable FROM friend_profiles LIMIT 0`;
		const [column] =
			await sql`SELECT is_nullable FROM information_schema.columns WHERE table_name='weekly_choices' AND column_name='next_at'`;
		assert.equal(column?.is_nullable, "YES");
		const rows =
			await sql`SELECT stage,auto_cards,blocks->0->>'text' as text FROM private_books`;
		if (history !== "fresh") {
			assert.equal(rows[0]?.stage, "review");
			assert.equal(rows[0]?.text, "Keep me");
			assert.equal(rows[0]?.auto_cards, history === "production");
		}
		const revision = async () =>
			(await sql`SELECT revision FROM catalog_revision WHERE singleton`)[0]
				.revision;
		let last = await revision();
		for (const table of [
			"books",
			"editions",
			"ideas",
			"catalog_manifests",
			"source_segments",
			"idea_support",
		]) {
			await sql`DELETE FROM ${sql(table)} WHERE false`;
			const next = await revision();
			assert.notEqual(next, last, table);
			last = next;
		}
	}
	console.log("Verified two migrations from", history);
}
try {
	await check();
} finally {
	await sql.close();
	rmSync(temp, { recursive: true, force: true });
}
