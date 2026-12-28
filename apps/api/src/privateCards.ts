import { reserveImport, cardReserve, productionImports } from "./importBudget";
import { analyze, AnalysisError } from "@riffle/ai/analysis";
import { Ledger } from "@riffle/ai/budget";
import { cardCount, type CardSet, type Details } from "@riffle/core/imports";
import { tables, type Database } from "@riffle/db";
import { and, eq, sql } from "drizzle-orm";
import { cloud, dispatch, usage } from "./cloud";
import type { Block } from "./imports";

const books = tables.imports;
export const canAnalyze = () =>
	!!process.env.SARVAM_API_KEY &&
	!process.env.CI &&
	(cloud || Number(process.env.RIFFLE_105B_LIMIT_INR) > 0);
export function plan(blocks: Block[]) {
	const pages = Math.ceil(
		blocks.reduce((sum, b) => sum + b.text.length, 0) / 1500,
	);
	return { pages, target: cardCount(pages) };
}

// Interleave sections so even the first batch samples the book broadly.
// Use original block ordinals throughout, including when clipping long pages.
export function passages(
	blocks: Block[],
	target: number,
	start: number,
	fiction: boolean,
) {
	const prose = blocks.flatMap((b, block) =>
		b.text.trim().length >= 140 &&
		!/project gutenberg|all rights reserved|copyright ©/i.test(b.text)
			? [block]
			: [],
	);
	const candidates =
		prose.length >= target
			? prose
			: blocks.flatMap((b, block) =>
					b.text.trim().length >= 30 ? [block] : [],
				);
	const ids = candidates.length
		? candidates
		: blocks.flatMap((b, i) => (b.imageOnly ? [] : [i]));
	if (!ids.length) throw Error("No readable passages");
	const length = fiction ? Math.ceil(ids.length * 0.8) : ids.length;
	const rounds = Math.ceil(target / 5);
	return Array.from({ length: Math.min(5, target - start) }, (_, i) => {
		const slot = i * rounds + Math.floor(start / 5);
		const pos = (slot * length) / target;
		const block = ids[Math.floor(pos)]!;
		const original = blocks[block]!.text;
		// Skip widely letter-spaced running headers without changing the source.
		const text =
			original.replace(/^(?:[A-Z] ){12,}(?=[A-Z].{99})/u, "") || original;
		const sentences = Array.from(
			new Intl.Segmenter("en", { granularity: "sentence" }).segment(text),
		);
		const startAt = Math.floor((pos % 1) * Math.max(0, text.length - 500));
		const begin =
			sentences.find((s) => s.index >= startAt && text.length - s.index >= 140)
				?.index ?? 0;
		const end =
			sentences.find((s) => s.index >= begin + 250)?.index ?? text.length;
		const excerpt = text.slice(begin, Math.min(end, begin + 550)).trim();
		return { block, text: excerpt || text.trim().slice(0, 550) };
	});
}
const cost = (u: { input: number; output: number }) =>
	u.input * 12 + u.output * 30;
export async function batch(
	id: string,
	details: Details,
	blocks: Block[],
	cards: CardSet,
	run = analyze,
) {
	const source =
		cards.through === undefined
			? passages(
					blocks,
					cards.target,
					cards.ideas.length,
					["fiction", "romance", "mystery"].includes(details.genre),
				)
			: passages(blocks.slice(0, cards.through + 1), 5, 0, false);
	const ledger =
		run !== analyze || cloud
			? new Ledger(":memory:", 5)
			: new Ledger(
					".riffle/105b.sqlite",
					Number(process.env.RIFFLE_105B_LIMIT_INR),
				);
	try {
		const result = await run({
			key: process.env.SARVAM_API_KEY ?? "",
			ledger,
			bookId: id,
			title: details.title,
			blocks: source.map((s) => s.text),
			count: source.length,
			maxTokens: 5000,
			privateBook: {
				overview: !cards.ideas.length,
				genre: details.genre,
				previous: cards.ideas.map((i) => i.hook),
			},
		});
		const seen = new Set(cards.ideas.map((i) => i.hook.trim().toLowerCase()));
		const ideas = result.ideas.map((idea, i) => {
			if (idea.block !== i || seen.has(idea.hook.trim().toLowerCase()))
				throw new AnalysisError("Repeated idea", result.usage);
			const block = source[i]!.block;
			return { ...idea, block, chapter: blocks[block]!.chapter };
		});
		return { ideas, overview: result.overview, usage: result.usage };
	} finally {
		ledger.close();
	}
}

export async function consumeCards(
	db: Database,
	id: string,
	generation: string,
	run = analyze,
) {
	const match = and(
		eq(books.id, id),
		eq(books.generation, generation),
		eq(books.stage, "ready"),
	);
	const [row] = await db
		.update(books)
		.set({
			lease: sql`date_trunc('milliseconds',now())+interval '120 seconds'`,
		})
		.where(and(match, sql`(lease is null or lease<now())`))
		.returning({
			cards: books.cards,
			details: books.details,
			blocks: books.blocks,
			lease: books.lease,
		});
	if (!row?.lease || !row.cards || !row.details)
		return !!(await db.select({ id: books.id }).from(books).where(match))[0];
	const { cards, details } = row;
	const current = and(match, eq(books.lease, row.lease));
	try {
		const settle =
			run === analyze && !productionImports()
				? await reserveImport(db, cardReserve)
				: undefined;
		const result = await batch(id, details, row.blocks as Block[], cards, run);
		cards.cost += cost(result.usage);
		await settle?.(cost(result.usage));
		if (cloud)
			await usage(db, "105b", result.usage.input + result.usage.output);
		if (result.overview) {
			cards.synopsis = result.overview.synopsis;
			if (!details.author) details.author = result.overview.author;
			if (details.genre === "general") details.genre = result.overview.genre;
		}
		cards.ideas.push(...result.ideas);
		if (cards.ideas.length >= cards.target) cards.status = "ready";
	} catch (e) {
		if (e instanceof AnalysisError && e.usage) cards.cost += cost(e.usage);
		cards.status = "failed";
		cards.reason =
			e instanceof Error && /budget|limit|spend/i.test(e.message)
				? "Spending limit reached."
				: e instanceof AnalysisError && e.usage
					? "Sarvam returned incomplete or invalid cards."
					: "Card generation failed. Try again.";
	}
	const more = cards.status === "working";
	const changed = await db
		.update(books)
		.set({
			cards,
			details,
			generation: more ? generation : null,
			lease: null,
			updated: new Date(),
		})
		.where(current)
		.returning({ id: books.id });
	return more && !!changed.length;
}
// Complete extraction and reserve the first batch in the same transaction.
// Hosted imports reuse their queue message for the next delivery.
export async function queueImportCards(
	tx: Pick<Database, "update">,
	id: string,
	generation: string,
	blocks: Block[],
) {
	const rows = await tx
		.update(books)
		.set({
			cards: {
				status: "working",
				target: plan(blocks).target,
				ideas: [],
				cost: 0,
				synopsis: "",
			},
			generation,
			autoCards: false,
		})
		.where(
			and(
				eq(books.id, id),
				eq(books.autoCards, true),
				eq(books.stage, "ready"),
			),
		)
		.returning({ id: books.id });
	return !!rows.length;
}
export function runLocalCards(db: Database, id: string, generation: string) {
	void (async () => {
		while (await consumeCards(db, id, generation)) {
			/* one reserved batch at a time */
		}
	})().catch(() => {
		/* Stale jobs can be resumed from the shelf. */
	});
}
export async function startCards(
	db: Database,
	user: string,
	id: string,
	details: Details,
	cards: CardSet | null,
	blocks: Block[],
	more: string | null,
) {
	const generation = crypto.randomUUID();
	if (blocks.every((b) => b.imageOnly)) return false;
	const base = plan(blocks).target;
	if (
		cards?.status === "ready" &&
		(more === null ||
			!/^\d+$/.test(more) ||
			Number(more) >= blocks.length ||
			cards.target >= base + 10)
	)
		return false;
	const next: CardSet = {
		status: "working",
		ideas: cards?.ideas ?? [],
		target:
			cards?.status === "ready" ? cards.target + 5 : (cards?.target ?? base),
		cost: cards?.cost ?? 0,
		synopsis: cards?.synopsis ?? "",
	};
	if (cards?.status === "ready") next.through = Number(more);
	else if (cards?.through !== undefined) next.through = cards.through;
	const rows = await db
		.update(books)
		.set({
			details,
			title: details.title,
			cards: next,
			generation,
			lease: null,
			updated: new Date(),
		})
		.where(
			and(
				eq(books.id, id),
				eq(books.userId, user),
				eq(books.stage, "ready"),
				sql`(generation is null or (updated<now()-interval '4 minutes' and (lease is null or lease<now()))) and coalesce(jsonb_array_length(cards->'ideas'),0)=${next.ideas.length}`,
			),
		)
		.returning({ id: books.id });
	if (!rows.length) return false;
	if (cloud) {
		try {
			await dispatch("process", id, generation);
		} catch {
			await db
				.update(books)
				.set({
					generation: null,
					cards: { ...next, status: "failed", reason: "Couldn’t queue cards." },
				})
				.where(
					and(
						eq(books.id, id),
						eq(books.generation, generation),
						sql`lease is null`,
					),
				);
		}
	} else runLocalCards(db, id, generation);
	return true;
}
