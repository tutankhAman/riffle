import type { Clip } from "@riffle/ai/speech";
import { type Database, tables } from "@riffle/db";
import { Unavailable } from "@riffle/media/jobs";
import { and, asc, eq, gte, sql } from "drizzle-orm";

const { ideas, editions, manifests, supports, segments } = tables;

const limit = 450;
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

function boundary(text: string, first: boolean) {
	const target = first ? 140 : limit;
	if (text.length <= target) return text.length;
	let sentence = 0,
		clause = 0,
		word = 0;
	let quoted = false;
	for (const match of text.slice(0, limit + 1).matchAll(/\S+(?=\s)/gu)) {
		const token = match[0];
		const end = match.index + token.length;
		for (const mark of token.match(/[“”"]/g) ?? [])
			quoted = mark === "“" || (mark === '"' && !quoted);
		if ((end > target && (sentence || clause)) || text.length - end < 32) break;
		word = end;
		if (
			end < 40 ||
			quoted ||
			/^(?:Mr|Mrs|Ms|Dr|Prof|Rev|Sr|Jr|St|Capt|[A-Z]|(?:[A-Z]\.)+[A-Z])\.$/u.test(
				token,
			)
		)
			continue;
		if (
			/[.?!।…][”’"')\]]*$/u.test(token) &&
			!/^[a-z]/.test(text[end + 1] ?? "")
		)
			sentence = end;
		else if (/[,;:—][”’"')\]]*$/u.test(token) && end >= 50) clause = end;
	}
	if (text.length <= limit && !sentence && !clause) return text.length;
	if (sentence || clause || word) return sentence || clause || word;
	// A single unusually long token has no whitespace boundary.
	let end = 0;
	for (const part of graphemes.segment(text)) {
		if (part.index + part.segment.length > limit) break;
		end = part.index + part.segment.length;
	}
	if (!end) throw new Unavailable();
	return end;
}

export function speechSegments(source: string) {
	const result: string[] = [];
	let text = source.trim();
	while (text) {
		const end = boundary(text, result.length === 0);
		result.push(text.slice(0, end));
		text = text.slice(end).trimStart();
	}
	return result;
}

type Position = { block: number; segment: number };
export async function resolveBookAudio(
	db: Database,
	idea: string,
	block?: number,
	segment = 0,
): Promise<
	Position & { editionId: string; clip: Clip; offset: number; next?: Position }
> {
	if (
		![block ?? 0, segment].every(
			(n) => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647,
		)
	)
		throw new Unavailable();

	// One snapshot binds the requested paragraph and its successor to the
	// authorized edition. Many original paragraphs have no discovery card.
	const [row, following] = await db
		.select({
			edition: editions.id,
			depth: editions.depth,
			metadata: manifests.metadata,
			ordinal: segments.ordinal,
			text: segments.content,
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
				sql`${segments.content} ~ '[[:alnum:]]'`,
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
		rights?.narrate !== true ||
		rights.distribute !== true ||
		rights.excerpt !== true ||
		(row.depth === "complete" && rights.full !== true)
	)
		throw new Unavailable();
	const parts = speechSegments(row.text);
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
