import { connect } from "@riffle/db";
import { createApp } from "./app";
import { cloud, purge } from "./cloud";
import { consume } from "./cloudBooks";

const { DATABASE_URL, BETTER_AUTH_SECRET, PUBLIC_ORIGIN } = process.env;
if (!DATABASE_URL || !BETTER_AUTH_SECRET || !PUBLIC_ORIGIN || !cloud)
	throw Error("Missing API configuration");
const db = connect(DATABASE_URL, 2);
const app = createApp(db, PUBLIC_ORIGIN, BETTER_AUTH_SECRET);
export default {
	async fetch(request: Request) {
		const path = new URL(request.url).pathname;
		if (path === "/v1/internal/import") {
			if (
				request.method !== "POST" ||
				request.headers.get("authorization") !==
					"Bearer " + process.env.GATEWAY_KEY
			)
				return new Response(null, { status: 403 });
			try {
				return await consume(db, await request.json());
			} catch {
				return new Response(null, { status: 503 });
			}
		}
		const result = await app.fetch(request);
		if (
			request.method === "DELETE" ||
			path === "/api/auth/delete-user" ||
			path === "/v1/me/imports/shelf"
		)
			await purge(db).catch(() => console.error("Media cleanup pending"));
		return result;
	},
};
