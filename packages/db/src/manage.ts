import { seedVoiceDemos } from "./voiceDemos";
import { publishCatalog } from "./prepared";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { connect } from "./index";
import { seed } from "./seed";
const action = process.argv[2];
const url =
	action === "migrate"
		? (process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL)
		: process.env.DATABASE_URL;
if (!url) throw new Error("Missing database URL");
const db = connect(url, 1);
try {
	if (action === "migrate") {
		await migrate(db, { migrationsFolder: import.meta.dir + "/../migrations" });
		await seedVoiceDemos(db);
	} else if (action === "seed") await seed(db);
	else if (action === "catalog")
		console.log("New editions", await publishCatalog(db));
	else throw new Error("Choose migrate, seed or catalog");
} finally {
	await db.$client.close();
}
