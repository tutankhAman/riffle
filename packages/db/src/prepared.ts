import retired from "../../../.catalog-cache/retired.json" with {
	type: "json",
};
import { and, eq, inArray, sql } from "drizzle-orm";
import { validateEdition, type Edition } from "@riffle/core/edition";
import type { Database } from "./index";
import {
	books,
	editions,
	ideas,
	manifests,
	segments,
	supports,
} from "./schema";

export async function loadCatalog(
	root = import.meta.dir + "/../../../.catalog-cache",
) {
	const files = Array.from(
		new Bun.Glob("*/*/edition.json").scanSync({ cwd: root }),
	).sort((a, b) => a.localeCompare(b, "en"));
	if (!files.length) throw new Error("No prepared editions");
	const result: Edition[] = [];
	for (const file of files) {
		const edition = validateEdition(await Bun.file(root + "/" + file).json());
		if (file !== edition.genre + "/" + edition.bookId + "/edition.json")
			throw new Error("Unexpected catalog location");
		result.push(edition);
	}
	return result;
}

export class RetiredEditionError extends Error {
	constructor() {
		super("Retired edition cannot be published");
	}
}

export async function publish(db: Database, inputs: unknown[]) {
	return writeEditions(
		db,
		inputs.map((input) => validateEdition(input)),
		"operator",
	);
}

// Only a full catalog refresh may withdraw other editions. Keep retirement and
// publication in one transaction so a rejected replacement leaves no changes.
export async function publishCatalog(db: Database) {
	return writeEditions(db, await loadCatalog(), "catalog");
}

// Versions are immutable. Replay must never re-enable withdrawn content, even
// when an unchanged seed is applied concurrently with a takedown.
async function writeEditions(
	db: Database,
	records: Edition[],
	scope: "operator" | "catalog",
) {
	if (!records.length) throw new Error("Empty publication");
	if (records.some((record) => retired.includes(record.id)))
		throw new RetiredEditionError();
	return db.transaction(async (tx) => {
		await tx.execute(sql`select pg_advisory_xact_lock(73361894)`);
		if (scope === "catalog") {
			await tx
				.update(editions)
				.set({ published: false })
				.where(
					and(eq(editions.published, true), inArray(editions.id, retired)),
				);
		}
		const existing = await tx
			.select()
			.from(manifests)
			.where(
				inArray(
					manifests.editionId,
					records.map((r) => r.id),
				),
			);
		const seen = new Map(
			existing.map((row) => [row.editionId, row.metadata.review.hash]),
		);
		const fresh = records.filter((r) => {
			const hash = seen.get(r.id);
			if (hash && hash !== r.review.hash)
				throw new Error("Changed edition requires a new version");
			return !hash;
		});
		if (!fresh.length) return 0;
		await tx
			.insert(books)
			.values(
				fresh.map((r) => ({
					id: r.bookId,
					title: r.title,
					author: r.author,
					genre: r.genre,
					cover: "/cover.svg",
				})),
			)
			.onConflictDoNothing();
		const works = await tx
			.select()
			.from(books)
			.where(
				inArray(
					books.id,
					fresh.map((r) => r.bookId),
				),
			);
		const byId = new Map(works.map((w) => [w.id, w]));
		for (const r of fresh) {
			const work = byId.get(r.bookId);
			if (
				!work ||
				work.title !== r.title ||
				work.author !== r.author ||
				work.genre !== r.genre
			)
				throw new Error("Book metadata conflict");
		}
		await tx.insert(editions).values(
			fresh.map((r) => ({
				id: r.id,
				bookId: r.bookId,
				version: r.version,
				depth: r.depth,
				original: true,
				published: true,
			})),
		);
		await tx.insert(manifests).values(
			fresh.map(({ ideas: _ideas, blocks: _blocks, ...metadata }) => ({
				editionId: metadata.id,
				metadata,
			})),
		);
		const source = fresh.flatMap((r) =>
			r.blocks.map(({ text, ...block }, ordinal) => ({
				...block,
				ordinal,
				editionId: r.id,
				content: text,
			})),
		);
		const cards = fresh.flatMap((r) =>
			r.ideas.map((idea, index) => {
				const block = r.blocks[idea.block]!;
				const start = block.text.indexOf(idea.quote);
				const { id, hook, hookHi, reveal, prompt, answer, topic } = idea;
				return {
					card: {
						id,
						editionId: r.id,
						ordinal: index + 1,
						chapter: block.chapter,
						hook,
						hookHi,
						paragraphs: [block.text],
						paragraphsHi: [],
						published: true,
					},
					span: {
						ideaId: id,
						editionId: r.id,
						ordinal: idea.block,
						start,
						end: start + idea.quote.length,
						topic,
						reveal,
						prompt,
						answer,
					},
				};
			}),
		);
		for (let i = 0; i < source.length; i += 500)
			await tx.insert(segments).values(source.slice(i, i + 500));
		for (let i = 0; i < cards.length; i += 500) {
			const batch = cards.slice(i, i + 500);
			await tx.insert(ideas).values(batch.map((c) => c.card));
			await tx.insert(supports).values(batch.map((c) => c.span));
		}
		return fresh.length;
	});
}
