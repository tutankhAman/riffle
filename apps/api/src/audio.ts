import {
	translatedSpeech,
	speechHeaders,
	readerText,
} from "./translatedSpeech";
import {
	isNarrationLocale,
	isReaderVoice,
	readerVoices,
} from "@riffle/core/languages";
import { opening } from "@riffle/db/editorial";
import { translate } from "./translate";
import { speechLimit } from "@riffle/ai/budget";
import { Buffer } from "node:buffer";
import { Elysia, t } from "elysia";
import { narrationStore, type Store } from "@riffle/infrastructure";
import { and, eq, sql } from "drizzle-orm";
import { tables, type Database } from "@riffle/db";
import {
	BudgetExhausted,
	mp3,
	speechKey,
	streamFlux,
	streamBulbul,
	type BulbulClip,
} from "@riffle/ai/speech";
import { resolveClip, developmentAudio, Unavailable } from "@riffle/media/jobs";
import { isActive } from "@riffle/media/release";
import { narrationCache } from "./onDemand";
import { resolveBookAudio } from "./bookAudio";

class GenerationDisabled extends Error {}
const path = "/v1/audio/:idea/:locale";
const params = t.Object({
	idea: t.String({ pattern: "^[a-z0-9-]+$", maxLength: 80 }),
	locale: t.String({ minLength: 2, maxLength: 2 }),
});
const index = t.Optional(t.Integer({ minimum: 0, maximum: 2147483647 }));
const query = t.Object({
	voice: t.Optional(t.String({ maxLength: 32 })),
	part: t.Optional(
		t.Union([t.Literal("book"), t.Literal("card"), t.Literal("translation")]),
	),
	phrase: index,
	fraction: t.Optional(t.Number({ minimum: 0, maximum: 1 })),
	heading: t.Optional(t.Literal("1")),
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
	generate?: (clip: BulbulClip) => Promise<Response>,
	localize = translate,
	canReadBook?: (headers: Headers) => Promise<boolean>,
) {
	const provider = development ? "flux" : "bulbul";
	// Keep streamed objects separate from unreviewed legacy batch output.
	const asset = (clip: BulbulClip) => "live/" + speechKey(provider, clip);
	const deliver = narrationCache(store);
	const env = process.env;
	const speak =
		generate ??
		(development
			? (clip: BulbulClip) => {
					if (clip.locale !== "en" && clip.locale !== "hi")
						throw new GenerationDisabled();
					return streamFlux(
						{ ...clip, locale: clip.locale },
						env.DEEPGRAM_API_KEY ?? "",
					);
				}
			: (clip: BulbulClip) => streamBulbul(clip, env.SARVAM_API_KEY ?? ""));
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
			"/v1/voice-demos/:locale/:voice",
			async ({ params: { locale, voice }, status }) => {
				if (!isNarrationLocale(locale) || !isReaderVoice(voice))
					return status(404, { error: "missing" });
				const demos = tables.voiceDemos;
				const [demo] = await db
					.select({ audio: demos.audio })
					.from(demos)
					.where(
						and(
							eq(demos.locale, locale),
							eq(demos.speaker, readerVoices[voice].speaker),
						),
					);
				if (!demo) return status(404, { error: "missing" });
				return new Response(Buffer.from(demo.audio, "base64"), {
					headers: {
						"content-type": "audio/mpeg",
						"cache-control": "public, max-age=86400",
						"x-content-type-options": "nosniff",
					},
				});
			},
		)
		.get(
			path,
			async ({ params: { idea, locale }, status }) => {
				try {
					if (locale !== "en" && locale !== "hi")
						return status(404, { error: "missing" });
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
				query: { voice, part, block, segment, heading, phrase = 0, fraction },
				status,
			}) => {
				if (request.headers.get("origin") !== origin)
					return status(403, { error: "origin" });
				if (voice !== undefined && (part !== "book" || !isReaderVoice(voice)))
					return status(400, { error: "invalid_request" });
				const reading = part === "translation";
				const book = part === "book" || reading;
				if (book && canReadBook && !(await canReadBook(request.headers)))
					return status(401, { error: "sign_in" });
				if (
					(heading && !reading) ||
					(reading && (locale === "en" || block === undefined)) ||
					!isNarrationLocale(locale) ||
					(!book && (block !== undefined || segment !== undefined)) ||
					(development &&
						!reading &&
						part !== "card" &&
						(part === "book"
							? locale !== "en"
							: locale !== "en" && locale !== "hi"))
				)
					return status(400, { error: "invalid_request" });
				try {
					const translated = locale !== "en" && (book || locale !== "hi");
					const resolve = () =>
						book
							? resolveBookAudio(
									db,
									idea,
									block,
									segment,
									reading
										? heading
											? "heading"
											: "translation"
										: translated
											? "translatedAudio"
											: "audio",
								)
							: resolveClip(
									db,
									idea,
									locale === "hi" ? "hi" : "en",
									translated,
								);
					const current = await resolve();
					if (reading && (!("block" in current) || current.block !== block))
						throw new Unavailable();
					const source = current.clip;
					const setup = book ? undefined : opening(idea);
					const fields: Record<string, string> =
						setup && source.text.startsWith(setup + " ")
							? { setup, hook: source.text.slice(setup.length + 1) }
							: { hook: source.text };
					if (translated && !reading && !enabled && part !== "card")
						throw new GenerationDisabled();
					const copy = translated
						? await localize(
								db,
								{ edition: current.editionId },
								book ? { text: source.text } : fields,
								locale,
								"previous" in current ? current.previous : undefined,
							)
						: fields;
					const prose =
						book && translated ? readerText(copy.text!, locale) : undefined;
					const allowed = async () => {
						const fresh = await resolve();
						return (
							fresh.editionId === current.editionId &&
							fresh.clip.text === source.text
						);
					};
					if (part === "card" || reading) {
						if (!(await allowed())) throw new Unavailable();
						return Response.json(reading ? { text: prose } : copy);
					}
					const spoken =
						prose !== undefined
							? translatedSpeech(prose, phrase, fraction)
							: undefined;
					const clip: BulbulClip = translated
						? {
								...source,
								locale,
								text: spoken
									? spoken.text
									: [copy.setup, copy.hook].filter(Boolean).join(" "),
							}
						: source;
					if (voice) clip.readerVoice = voice;
					const key = asset(clip);
					const response = await deliver(key, allowed, async () => {
						request.signal.throwIfAborted();
						if (!enabled) throw new GenerationDisabled();
						await reserve(db, key, current.editionId);
						request.signal.throwIfAborted();
						return speak(clip);
					});
					if ("block" in current) {
						response.headers.set(
							"X-Speech-Text",
							encodeURIComponent(current.clip.text),
						);
						if (spoken) speechHeaders(response.headers, spoken);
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
