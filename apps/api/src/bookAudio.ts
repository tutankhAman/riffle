import {
	readingSegments,
	speechSegments as split,
} from "@riffle/core/speechSegments";
import type { Clip } from "@riffle/ai/speech";
import { type Database, tables } from "@riffle/db";
import { Unavailable } from "@riffle/media/jobs";
import { and, asc, eq, gte, sql } from "drizzle-orm";

const { ideas, editions, manifests, supports, segments } = tables;

export function speechSegments(text: string) {
	try {
		return split(text);
	} catch (error) {
		if (error instanceof RangeError) throw new Unavailable();
		throw error;
	}
}

type Position = { block: number; segment: number };
export async function resolveBookAudio(
	db: Database,
	idea: string,
	block?: number,
	segment = 0,
	purpose: "audio" | "translatedAudio" | "translation" | "heading" = "audio",
): Promise<
	Position & {
		editionId: string;
		previous?: string;
		clip: Clip;
		offset: number;
		next?: Position;
	}
> {
	if (
		![block ?? 0, segment].every(
			(n) => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647,
		)
	)
		throw new Unavailable();

	// One snapshot binds the requested paragraph and its successor to the
	// authorized edition. Many original paragraphs have no discovery card.
	const reading = purpose === "translation" || purpose === "heading";
	const [row, following] = await db
		.select({
			edition: editions.id,
			depth: editions.depth,
			metadata: manifests.metadata,
			ordinal: segments.ordinal,
			text: purpose === "heading" ? segments.chapter : segments.content,
			previous:
				purpose === "translation" || purpose === "translatedAudio"
					? sql<
							string | null
						>`(select right(string_agg(prev.content, ' ' order by prev.ordinal), 1000) from source_segments prev where prev.edition_id=${segments.editionId} and prev.ordinal between ${segments.ordinal}-6 and ${segments.ordinal}-1 and prev.chapter=${segments.chapter})`
					: sql<null>`null`,
		})
		.from(ideas)
		.innerJoin(editions, eq(ideas.editionId, editions.id))
		.innerJoin(manifests, eq(manifests.editionId, editions.id))
		.innerJoin(supports, eq(supports.ideaId, ideas.id))
		.innerJoin(
			segments,
			and(
				eq(segments.editionId, editions.id),
				gte(segments.ordinal, block ?? supports.ordinal),
			),
		)
		.where(
			and(
				eq(ideas.id, idea),
				eq(ideas.published, true),
				eq(editions.published, true),
				eq(editions.original, true),
				// Skip ornamental scene breaks like "* * *" without a synthesis request.
				reading ? undefined : sql`${segments.content} ~ '[[:alnum:]]'`,
			),
		)
		.orderBy(asc(segments.ordinal))
		.limit(2);
	const rights = row?.metadata?.rights;
	if (
		!row ||
		row.metadata?.id !== row.edition ||
		row.metadata.depth !== row.depth ||
		!row.metadata.review?.by?.trim() ||
		(!reading && rights?.narrate !== true) ||
		(purpose !== "audio" && rights?.translate !== true) ||
		rights?.distribute !== true ||
		rights.excerpt !== true ||
		(row.depth === "complete" && rights.full !== true)
	)
		throw new Unavailable();
	const parts =
		purpose !== "audio" ? readingSegments(row.text) : speechSegments(row.text);
	const text = parts[segment];
	if (!text) throw new Unavailable();
	let offset = 0;
	for (const part of parts.slice(0, segment))
		offset = row.text.indexOf(part, offset) + part.length;
	offset = row.text.indexOf(text, offset);
	const next =
		segment + 1 < parts.length
			? { block: row.ordinal, segment: segment + 1 }
			: following
				? { block: following.ordinal, segment: 0 }
				: undefined;
	return {
		editionId: row.edition,
		...(purpose !== "audio"
			? {
					previous: [row.previous, ...parts.slice(0, segment)]
						.filter(Boolean)
						.join(" ")
						.slice(-1000),
				}
			: {}),
		clip: {
			locale: "en",
			text,
			// A paragraph reached through two different cards shares one recording.
			scope: "public/" + row.edition + "/book",
			idea: row.ordinal + "/" + segment,
		},
		offset,
		block: row.ordinal,
		segment,
		...(next ? { next } : {}),
	};
}
