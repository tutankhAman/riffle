import { site } from "./site";
import { connect } from "@riffle/db";
import { createApp } from "./app";
const { DATABASE_URL, PUBLIC_ORIGIN, BETTER_AUTH_SECRET, PORT } = process.env;
if (!DATABASE_URL || !PUBLIC_ORIGIN || !BETTER_AUTH_SECRET)
	throw new Error("Missing API configuration");
const db = connect(DATABASE_URL);
const app = createApp(db, PUBLIC_ORIGIN, BETTER_AUTH_SECRET);
if (process.env.RIFFLE_SERVE_SITE === "true")
	app.use(site(import.meta.dir + "/../../web/dist"));
app.listen({
	port: Number(PORT ?? 3000),
	hostname: process.env.HOST ?? "127.0.0.1",
});
async function stop() {
	await app.stop();
	await db.$client.close();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
