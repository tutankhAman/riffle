import { speechLimit } from "@riffle/ai/budget";
import { Buffer } from "node:buffer";
import { Elysia, t } from "elysia";
import { narrationStore, type Store } from "@riffle/infrastructure";
import { eq, sql } from "drizzle-orm";
import { tables, type Database } from "@riffle/db";
import {
	BudgetExhausted,
	mp3,
	speechKey,
	streamFlux,
	streamBulbul,
	type Clip,
} from "@riffle/ai/speech";
import { resolveClip, developmentAudio, Unavailable } from "@riffle/media/jobs";
import { isActive } from "@riffle/media/release";
import { narrationCache } from "./onDemand";
import { resolveBookAudio } from "./bookAudio";

class GenerationDisabled extends Error {}
const path = "/v1/audio/:idea/:locale";
const params = t.Object({
	idea: t.String({ pattern: "^[a-z0-9-]+$", maxLength: 80 }),
	locale: t.Union([t.Literal("en"), t.Literal("hi")]),
});
const index = t.Optional(t.Integer({ minimum: 0, maximum: 2147483647 }));
const query = t.Object({
	part: t.Optional(t.Literal("book")),
	block: index,
	segment: index,
});

// The index is also the withdrawal checklist. A second API process cannot
// start the same paid request during the provider's 45 second timeout.
async function reserve(db: Database, key: string, editionId: string) {
	const { narrationAssets, editions } = tables;
	const until = sql`now()+interval '60 seconds'`;
	await db.transaction(async (tx) => {
		const [row] = await tx
			.select({ published: editions.published })
			.from(editions)
			.where(eq(editions.id, editionId))
			.for("share");
		if (!row?.published) throw new Unavailable();
		const [claim] = await tx
			.insert(narrationAssets)
			.values({ key, editionId, reservedUntil: until })
			.onConflictDoUpdate({
				target: narrationAssets.key,
				set: { reservedUntil: until },
				setWhere: sql`${narrationAssets.reservedUntil} <= now()`,
			})
			.returning();
		if (!claim) throw Error("Narration already reserved");
	});
}

export function audioRoutes(
	db: Database,
	origin: string,
	store: Store = narrationStore(),
	development = developmentAudio(origin, process.env),
	generate?: (clip: Clip) => Promise<Response>,
) {
	const provider = development ? "flux" : "bulbul";
	// Keep streamed objects separate from unreviewed legacy batch output.
	const asset = (clip: Clip) => "live/" + speechKey(provider, clip);
	const deliver = narrationCache(store);
	const env = process.env;
	const speak =
		generate ??
		(development
			? (clip: Clip) => streamFlux(clip, env.DEEPGRAM_API_KEY ?? "")
			: (clip: Clip) => streamBulbul(clip, env.SARVAM_API_KEY ?? ""));
	const enabled =
		!!generate ||
		(!env.CI &&
			(development
				? !!env.DEEPGRAM_API_KEY &&
					speechLimit(env.RIFFLE_DEEPGRAM_CHARACTER_LIMIT) > 0
				: env.RIFFLE_AUDIO_MODE === "release" &&
					!!env.SARVAM_API_KEY &&
					Number(env.RIFFLE_BULBUL_LIMIT_INR) > 0));
	return new Elysia()
		.get(
			path,
			async ({ params: { idea, locale }, status }) => {
				try {
					const { clip, key } = await resolveClip(db, idea, locale);
					let bytes = await store.get(asset(clip));
					if (bytes) mp3(Buffer.from(bytes));
					if (!bytes && !development) {
						const legacy = speechKey("bulbul", clip);
						const approved = await store.get(legacy);
						if (approved && (await isActive(store, legacy, approved)))
							bytes = approved;
					}
					if (!bytes) return status(404, { error: "missing" });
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
			async ({
				request,
				params: { idea, locale },
				query: { part, block, segment },
				status,
			}) => {
				if (request.headers.get("origin") !== origin)
					return status(403, { error: "origin" });
				if (
					part ? locale !== "en" : block !== undefined || segment !== undefined
				)
					return status(400, { error: "invalid_request" });
				try {
					const resolve = () =>
						part
							? resolveBookAudio(db, idea, block, segment)
							: resolveClip(db, idea, locale);
					const current = await resolve();
					const key = asset(current.clip);
					const response = await deliver(
						key,
						async () => asset((await resolve()).clip) === key,
						async () => {
							request.signal.throwIfAborted();
							if (!enabled) throw new GenerationDisabled();
							await reserve(db, key, current.editionId);
							request.signal.throwIfAborted();
							return speak(current.clip);
						},
					);
					if ("block" in current) {
						response.headers.set(
							"X-Speech-Text",
							encodeURIComponent(current.clip.text),
						);
						response.headers.set("X-Speech-Offset", String(current.offset));
						response.headers.set("X-Block", String(current.block));
						response.headers.set("X-Segment", String(current.segment));
						if (current.next) {
							response.headers.set("X-Next-Block", String(current.next.block));
							response.headers.set(
								"X-Next-Segment",
								String(current.next.segment),
							);
						}
					}
					return response;
				} catch (error) {
					if (error instanceof Unavailable)
						return status(404, { error: "missing" });
					if (error instanceof BudgetExhausted)
						return status(429, { error: "budget_exhausted" });
					if (error instanceof GenerationDisabled)
						return status(503, { error: "generation_disabled" });
					return status(503, { error: "unavailable" });
				}
			},
			{ params, query },
		);
}
