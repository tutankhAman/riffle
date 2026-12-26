import { isNarrationLocale } from "@riffle/core/languages";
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
		if (request.headers.get("x-narration-consent") !== "sarvam")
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
		const [row] = await db
			.select({
				text: sql<string>`${books.blocks}->${block}::int->>'text'`,
				size: sql<number>`jsonb_array_length(${books.blocks})`,
			})
			.from(books)
			.where(match);
		if (!row?.text) return unavailable();
		const parts = speechSegments(row.text),
			text = parts[segment];
		if (!text) return unavailable();
		const clip: BulbulClip = {
			text,
			locale,
			idea: block + "/" + segment,
			scope: "private/" + id,
		};
		const key = id + "/" + speechKey("bulbul", clip);
		try {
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
			let start = 0;
			for (const part of parts.slice(0, segment))
				start = row.text.indexOf(part, start) + part.length;
			const h = response.headers;
			h.set("X-Speech-Text", encodeURIComponent(text));
			h.set("X-Speech-Offset", String(row.text.indexOf(text, start)));
			h.set("X-Block", String(block));
			h.set("X-Segment", String(segment));
			const more = segment + 1 < parts.length;
			if (more || block + 1 < row.size) {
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
