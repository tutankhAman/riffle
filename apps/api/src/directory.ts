import { latest, revision } from "./catalogCache";
import { tables, type Database } from "@riffle/db";
import { and, asc, eq, gte, inArray, or, sql } from "drizzle-orm";
import type { DirectoryEntry } from "@riffle/core/catalog";
import { Elysia, t } from "elysia";
import {
	continuation,
	continuationPosition,
	excerptStart,
} from "./openings/continuation";
import { withSetup } from "./openings";

const { books, editions, ideas, manifests, supports, segments } = tables;
export const eligible = and(
	eq(ideas.published, true),
	eq(editions.published, true),
	eq(editions.original, true),
	sql`${manifests.metadata}->>'id' = ${editions.id}`,
	sql`${manifests.metadata}->>'depth' = ${editions.depth}`,
	sql`${manifests.metadata}->'rights' @> '{"distribute":true,"excerpt":true,"translate":true}'::jsonb`,
	or(
		eq(editions.depth, "excerpt"),
		sql`${manifests.metadata}->'rights' @> '{"full":true}'::jsonb`,
	),
);
const sourceOrder = [
	asc(supports.ordinal),
	asc(supports.start),
	asc(ideas.ordinal),
];
type Filter = { ideas?: string[]; books?: string[] };
type Connection = Pick<Database, "select">;
export async function directory(
	db: Connection,
	filter?: Filter,
): Promise<DirectoryEntry[]> {
	if (filter && !filter.ideas?.length && !filter.books?.length) return [];
	const selected = or(
		filter?.books?.length
			? inArray(
					segments.editionId,
					db
						.select({ id: editions.id })
						.from(editions)
						.where(inArray(editions.bookId, filter.books)),
				)
			: undefined,
		filter?.ideas?.length
			? inArray(
					segments.editionId,
					db
						.select({ id: ideas.editionId })
						.from(ideas)
						.where(inArray(ideas.id, filter.ideas)),
				)
			: undefined,
	);
	// Weight source blocks before joining cards. An uncurated block still counts
	// once, even when several ideas happen to cite the same neighboring block.
	const weighted = db
		.select({
			editionId: segments.editionId,
			ordinal: segments.ordinal,
			weight: sql<number>`char_length(${segments.content})`.as("weight"),
			totalWeight:
				sql<number>`sum(char_length(${segments.content})) over (partition by ${segments.editionId})`
					.mapWith(Number)
					.as("total_weight"),
		})
		.from(segments)
		.where(selected)
		.as("weighted");
	// Filter to cited blocks before joining weighted source text. Keep the query
	// boundary so PostgreSQL cannot pair every card with every block in its book.
	const cited = db
		.select({
			id: ideas.id,
			bookId: editions.bookId,
			title: books.title,
			author: books.author,
			genre: books.genre,
			cover: books.cover,
			access: editions.depth,
			chapter: ideas.chapter,
			number: ideas.ordinal,
			editionId: ideas.editionId,
			blockCount: sql<number>`jsonb_array_length(${ideas.paragraphs})`.as(
				"block_count",
			),
			sourceOrdinal: sql<number>`${supports.ordinal}`.as("source_ordinal"),
			sourceStart: supports.start,
			bookSize: sql<number>`count(*) over (partition by ${editions.id})`
				.mapWith(Number)
				.as("book_size"),
		})
		.from(books)
		.innerJoin(editions, eq(books.id, editions.bookId))
		.innerJoin(manifests, eq(manifests.editionId, editions.id))
		.innerJoin(ideas, eq(ideas.editionId, editions.id))
		.innerJoin(supports, eq(ideas.id, supports.ideaId))
		.where(eligible)
		.as("cited");
	const rows = await db
		.select({
			id: cited.id,
			bookId: cited.bookId,
			title: cited.title,
			author: cited.author,
			genre: cited.genre,
			cover: cited.cover,
			access: cited.access,
			chapter: cited.chapter,
			number: cited.number,
			editionId: cited.editionId,
			blockCount: cited.blockCount,
			sourceOrdinal: cited.sourceOrdinal,
			bookSize: cited.bookSize,
			weight: weighted.weight,
			totalWeight: weighted.totalWeight,
		})
		.from(cited)
		.innerJoin(
			weighted,
			and(
				eq(weighted.editionId, cited.editionId),
				eq(weighted.ordinal, cited.sourceOrdinal),
			),
		)
		.orderBy(
			asc(cited.editionId),
			asc(cited.sourceOrdinal),
			asc(cited.sourceStart),
			asc(cited.number),
		);
	return rows.flatMap((r) =>
		r.access === "retelling"
			? []
			: [
					{
						...r,
						access: r.access,
						chapter: r.chapter ?? "Chapter " + r.number,
					},
				],
	);
}
type DirectoryItem = Pick<
	DirectoryEntry,
	"id" | "number" | "weight" | "chapter" | "blockCount" | "sourceOrdinal"
>;
type DirectoryGroup = {
	edition: Omit<DirectoryEntry, keyof DirectoryItem>;
	items: DirectoryItem[];
};
export function directoryRoutes(db: Database) {
	const groupsFor = latest<DirectoryGroup[]>();
	const compressed = latest<Uint8Array<ArrayBuffer>>();
	return new Elysia()
		.get(
			"/v1/directory",
			async ({ set, request, status }) => {
				const version = await revision(db);
				const tag = 'W/"directory-1-' + version + '"';
				set.headers.etag = tag;
				set.headers["x-catalog-revision"] = version;
				set.headers["cache-control"] = "private, no-cache, must-revalidate";
				set.headers.vary = "Accept-Encoding";
				if (request.headers.get("if-none-match") === tag) return status(304);
				return groupsFor(version, async () => {
					const groups = new Map<string, DirectoryGroup>();
					for (const {
						id,
						number,
						weight,
						chapter,
						blockCount,
						sourceOrdinal,
						...edition
					} of await directory(db)) {
						let group = groups.get(edition.editionId);
						if (!group) {
							group = { edition, items: [] };
							groups.set(edition.editionId, group);
						}
						group.items.push({
							id,
							number,
							weight,
							chapter,
							blockCount,
							...(sourceOrdinal === undefined ? {} : { sourceOrdinal }),
						});
					}
					return [...groups.values()];
				});
			},
			{
				async mapResponse({ request, responseValue, set }) {
					set.headers.vary = "Accept-Encoding";
					const encodings = request.headers.get("accept-encoding")?.split(",");
					if (
						!encodings?.some(
							(value) => value.trim().toLowerCase() === "gzip",
						) ||
						!Array.isArray(responseValue)
					)
						return;
					// The directory contains public metadata only. Keep the rights
					// check live on every load, even where there is no CDN.
					return new Response(
						await compressed(String(set.headers.etag), async () =>
							Bun.gzipSync(JSON.stringify(responseValue), { level: 6 }),
						),
						{
							headers: {
								"content-encoding": "gzip",
								"content-type": "application/json",
							},
						},
					);
				},
			},
		)
		.get(
			"/v1/editions/:id/volume",
			async ({ params, query, status }) => {
				// Require a live curated anchor and full distribution rights in the same
				// statement that returns each window of original text.
				const rows = await db
					.select({
						ordinal: segments.ordinal,
						chapter: segments.chapter,
						text: segments.content,
						before: sql<number>`(select coalesce(sum(char_length(content)),0)::int from source_segments where edition_id=${params.id} and ordinal<${query.start})`,
						total: sql<number>`(select count(*)::int from source_segments where edition_id=${params.id})`,
						contents: sql<
							{ chapter: string; ordinal: number; characters: number }[]
						>`(select json_agg(c order by c.ordinal) from (select chapter,min(ordinal) as ordinal,sum(char_length(content)) as characters from source_segments where edition_id=${params.id} group by chapter)c)`,
					})
					.from(editions)
					.innerJoin(manifests, eq(manifests.editionId, editions.id))
					.innerJoin(ideas, eq(ideas.editionId, editions.id))
					.innerJoin(supports, eq(ideas.id, supports.ideaId))
					.innerJoin(segments, eq(segments.editionId, editions.id))
					.where(
						and(
							eligible,
							eq(editions.depth, "complete"),
							eq(editions.id, params.id),
							eq(ideas.id, query.idea),
							gte(segments.ordinal, query.start),
						),
					)
					.orderBy(asc(segments.ordinal))
					.limit(25);
				if (!rows[0] || rows[0].ordinal !== query.start)
					return status(404, { error: "missing" });
				return {
					contents: rows[0].contents,
					total: rows[0].total,
					before: rows[0].before,
					blocks: rows
						.slice(0, 24)
						.map(({ ordinal, chapter, text }) => ({ ordinal, chapter, text })),
					next: rows[24]?.ordinal ?? null,
				};
			},
			{
				params: t.Object({ id: t.String({ maxLength: 80 }) }),
				query: t.Object({
					idea: t.String({ maxLength: 100 }),
					start: t.Integer({ minimum: 0, maximum: 49999 }),
				}),
			},
		)
		.get(
			"/v1/editions/:id/text",
			async ({ params, query, status }) => {
				const after = query.after ?? "";
				const point = continuationPosition(after);
				// Read only the requested card's continuation, under the same
				// publication and full-text permissions as the selected passage.
				const chapters = await db
					.select({
						id: ideas.id,
						hook: ideas.hook,
						hookHi: ideas.hookHi,
						reveal: supports.reveal,
						topic: supports.topic,
						prompt: supports.prompt,
						answer: supports.answer,
						en: ideas.paragraphs,
						lines: point
							? sql<
									string[]
								>`case when ${ideas.id} = ${after} and ${editions.depth} = 'complete'
                            then array(select s.content from source_segments s
                                where s.edition_id = ${editions.id} and s.ordinal >= ${Math.max(0, point.block - 2)}
                                order by s.ordinal limit 8)
                            else array[]::text[] end`
							: sql<string[]>`array[]::text[]`,
					})
					.from(editions)
					.innerJoin(manifests, eq(manifests.editionId, editions.id))
					.innerJoin(ideas, eq(ideas.editionId, editions.id))
					.innerJoin(supports, eq(supports.ideaId, ideas.id))
					.where(and(eligible, eq(editions.id, params.id)))
					.orderBy(...sourceOrder);
				if (!chapters.length) return status(404, { error: "missing" });
				return chapters.map(({ lines, ...row }) => {
					const card = withSetup(row);
					if (!point || !lines.length)
						return { ...card, continuation: undefined };
					const next = continuation(
						row.id,
						lines.slice(Math.min(2, point.block)),
					);
					const start = excerptStart(
						row.id,
						card.setup + " " + card.hook,
						lines,
					);
					return {
						...card,
						continuation: next ? { ...next, start } : undefined,
					};
				});
			},
			{
				params: t.Object({ id: t.String({ maxLength: 80 }) }),
				query: t.Object({ after: t.Optional(t.String({ maxLength: 100 })) }),
			},
		);
}
