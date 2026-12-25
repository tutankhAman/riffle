import { Elysia, t } from "elysia";
import { eq } from "drizzle-orm";
import { LocalStore, type Store } from "@riffle/infrastructure";
import { type Database, tables } from "@riffle/db";
import { speechKey } from "@riffle/ai/speech";
import {
	requestClip,
	resolveClip,
	developmentAudio,
	Unavailable,
} from "@riffle/media/jobs";
import { isActive } from "@riffle/media/release";

const path = "/v1/audio/:idea/:locale";
const params = t.Object({
	idea: t.String({ pattern: "^[a-z0-9-]+$", maxLength: 80 }),
	locale: t.Union([t.Literal("en"), t.Literal("hi")]),
});
const { jobs } = tables;
async function state(db: Database, id: string) {
	const [row] = await db
		.select({ status: jobs.status, output: jobs.output })
		.from(jobs)
		.where(eq(jobs.id, id));
	return row;
}

export function audioRoutes(
	db: Database,
	origin: string,
	store: Store = new LocalStore(".riffle/media"),
	development = developmentAudio(origin, process.env),
) {
	return new Elysia()
		.get(
			path,
			async ({ params: { idea, locale }, status }) => {
				try {
					const { clip, id, key } = await resolveClip(db, idea, locale);
					if (development) {
						const job = await state(db, id);
						if (job?.status === "dead")
							return status(503, { error: "unavailable" });
						if (job?.status !== "ready" || job.output !== key)
							return status(404, { error: "missing" });
					}
					const asset = development ? key : speechKey("bulbul", clip);
					const bytes = await store.get(asset);
					if (
						!bytes ||
						(!development && !(await isActive(store, asset, bytes)))
					)
						return status(404, { error: "missing" });
					// A withdrawal or replacement can race a storage read.
					if ((await resolveClip(db, idea, locale)).key !== key)
						throw new Unavailable();
					return new Response(bytes.slice(), {
						headers: {
							"content-type": "audio/mpeg",
							"cache-control": "private, no-store",
							"x-content-type-options": "nosniff",
						},
					});
				} catch (error) {
					if (error instanceof Unavailable)
						return status(404, { error: "missing" });
					return status(503, { error: "unavailable" });
				}
			},
			{ params },
		)
		.post(
			path,
			async ({ request, params: { idea, locale }, status }) => {
				if (request.headers.get("origin") !== origin)
					return status(403, { error: "origin" });
				if (!development) return status(503, { error: "unavailable" });
				try {
					const { id, key } = await requestClip(db, idea, locale);
					const job = await state(db, id);
					if (
						job?.status === "ready" &&
						job.output === key &&
						(await store.get(key))
					)
						return { ready: true };
					if (job?.status === "queued" || job?.status === "running")
						return status(202, { ready: false });
					return status(503, { error: "unavailable" });
				} catch (error) {
					if (error instanceof Unavailable)
						return status(404, { error: "missing" });
					return status(503, { error: "unavailable" });
				}
			},
			{ params },
		);
}
