import {
	translatedSpeech,
	speechHeaders,
	readerText,
} from "./translatedSpeech";
import { readingSegments } from "@riffle/core/speechSegments";
import { translate } from "./translate";
import { isNarrationLocale, isReaderVoice } from "@riffle/core/languages";
import { cloud, scoped, usage } from "./cloud";
import { Buffer } from "node:buffer";
import { and, eq, sql } from "drizzle-orm";
import { tables, type Database } from "@riffle/db";
import {
	BudgetExhausted,
	speechKey,
	streamBulbul,
	type BulbulClip,
} from "@riffle/ai/speech";
import { speechSegments } from "./bookAudio";
import { narrationCache } from "./onDemand";

const { imports: books, recordings } = tables;
const unavailable = () => new Response(null, { status: 404 });
export function privateSpeech(
	db: Database,
	synthesize?: (clip: BulbulClip) => Promise<Response>,
	localize = translate,
) {
	const deliver = narrationCache(
		cloud
			? scoped("private/")
			: {
					async get(key) {
						const [row] = await db
							.select({ audio: recordings.audio })
							.from(recordings)
							.where(eq(recordings.key, key));
						return row ? Buffer.from(row.audio, "base64") : null;
					},
					async put(key, bytes) {
						const book = key.slice(0, 36);
						await db
							.insert(recordings)
							.values({
								key,
								book,
								audio: Buffer.from(bytes).toString("base64"),
							})
							.onConflictDoNothing();
					},
					async remove(key) {
						await db.delete(recordings).where(eq(recordings.key, key));
					},
				},
	);
	return async (
		userId: string,
		id: string,
		query: URLSearchParams,
		request: Request,
	) => {
		const part = query.get("part");
		const voice = query.get("voice");
		if (voice !== null && (part !== "book" || !isReaderVoice(voice)))
			return new Response(null, { status: 400 });
		if (
			part !== "card" &&
			request.headers.get(
				part === "translation"
					? "x-translation-consent"
					: "x-narration-consent",
			) !== "sarvam"
		)
			return unavailable();
		const locale = request.headers.get("x-narration-language") ?? "en";
		if (!isNarrationLocale(locale)) return new Response(null, { status: 400 });
		const block = Number(query.get("block") ?? 0),
			segment = Number(query.get("segment") ?? 0);
		if (
			![block, segment].every(
				(n) => Number.isSafeInteger(n) && n >= 0 && n < 100000,
			)
		)
			return unavailable();
		const match = and(
			eq(books.userId, userId),
			eq(books.id, id),
			eq(books.stage, "ready"),
		);
		try {
			const card = part === "card" || part === "hook";
			let translated = false;
			let reelGenre: string | undefined;
			let source = "",
				spoken = "",
				start = 0,
				total = 0,
				count = 0;
			if (card) {
				const number = query.get("number");
				if (!number || !/^(0|[1-9]\d?)$/.test(number)) return unavailable();
				const [record] = await db
					.select({
						cards: books.cards,
						genre: sql<string | null>`${books.details}->>'genre'`,
					})
					.from(books)
					.where(match);
				const idea = record?.cards?.ideas[Number(number)];
				if (!idea) return unavailable();
				const { setup, hook, reveal, prompt, answer } = idea;
				const fields = {
					setup: setup ?? idea.topic,
					hook,
					reveal,
					prompt,
					answer,
				};
				const copy =
					locale === "en"
						? fields
						: locale === "hi"
							? {
									...fields,
									setup: idea.setupHi ?? idea.topic,
									hook: idea.hookHi,
								}
							: await localize(db, { book: id }, fields, locale);
				if (part === "card") return Response.json(copy);
				reelGenre = record?.genre ?? undefined;
				spoken = [copy.setup, copy.hook].filter(Boolean).join(" ");
			} else {
				const [row] = await db
					.select({
						text:
							part === "translation" && query.get("heading") === "1"
								? sql<string>`${books.blocks}->${block}::int->>'chapter'`
								: sql<string>`${books.blocks}->${block}::int->>'text'`,
						size: sql<number>`jsonb_array_length(${books.blocks})`,
						language: sql<string | null>`${books.details}->>'language'`,
					})
					.from(books)
					.where(match);
				if (!row?.text) return unavailable();
				translated = locale !== (row.language ?? "en");
				const parts =
					part === "translation" || translated
						? readingSegments(row.text)
						: speechSegments(row.text);
				source = parts[segment] ?? "";
				if (!source) return unavailable();
				for (const part of parts.slice(0, segment))
					start = row.text.indexOf(part, start) + part.length;
				start = row.text.indexOf(source, start);
				total = row.size;
				count = parts.length;
				spoken = !translated
					? source
					: (
							await localize(
								db,
								{ book: id },
								{ text: source },
								locale,
								row.text.slice(Math.max(0, start - 700), start),
							)
						).text!;
			}
			if (translated) spoken = readerText(spoken, locale);
			if (part === "translation")
				return Response.json(
					{ text: spoken },
					{ headers: { "Cache-Control": "private, no-store" } },
				);
			const partAudio = translated
				? translatedSpeech(
						spoken,
						Number(query.get("phrase") ?? 0),
						query.has("fraction") ? Number(query.get("fraction")) : undefined,
					)
				: undefined;
			const clip: BulbulClip = {
				reelGenre,
				readerVoice: voice ?? undefined,
				text: partAudio?.text ?? spoken,
				locale,
				idea: card ? "hook/" + query.get("number") : block + "/" + segment,
				scope: "private/" + id,
			};
			const key = id + "/" + speechKey("bulbul", clip);
			const response = await deliver(
				key,
				async () =>
					!!(await db.select({ id: books.id }).from(books).where(match))[0],
				async () => {
					request.signal.throwIfAborted();
					if (synthesize) return synthesize(clip);
					if (cloud) {
						await usage(db, "bulbul", Array.from(clip.text).length);
						return streamBulbul(clip, process.env.SARVAM_API_KEY!, true);
					}
					if (process.env.RIFFLE_AUDIO_MODE !== "release") throw Error();
					return streamBulbul(clip, process.env.SARVAM_API_KEY ?? "");
				},
			);
			if (card) return response;
			const h = response.headers;
			h.set("X-Speech-Text", encodeURIComponent(source));
			if (partAudio) speechHeaders(h, partAudio);
			h.set("X-Speech-Offset", String(start));
			h.set("X-Block", String(block));
			h.set("X-Segment", String(segment));
			const more = segment + 1 < count;
			if (more || block + 1 < total) {
				h.set("X-Next-Block", String(more ? block : block + 1));
				h.set("X-Next-Segment", String(more ? segment + 1 : 0));
			}
			return response;
		} catch (error) {
			if (error instanceof BudgetExhausted)
				return Response.json({ error: "budget_exhausted" }, { status: 429 });
			return new Response(null, { status: 503 });
		}
	};
}
