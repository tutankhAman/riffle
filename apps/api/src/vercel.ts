import { connect } from "@riffle/db";
import { createApp } from "./app";

const { DATABASE_URL, BETTER_AUTH_SECRET, PUBLIC_ORIGIN } = process.env;
if (!DATABASE_URL || !BETTER_AUTH_SECRET || !PUBLIC_ORIGIN)
	throw Error("Missing API configuration");

const app = createApp(
	connect(DATABASE_URL, 2),
	PUBLIC_ORIGIN,
	BETTER_AUTH_SECRET,
);
export default {
	fetch(request: Request) {
		const path = new URL(request.url).pathname;
		if (path.startsWith("/v1/me/imports/") || path.startsWith("/v1/audio/"))
			return new Response(null, { status: 404 });
		return app.fetch(request);
	},
};
