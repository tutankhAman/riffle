import connections from "../../../.catalog-cache/related.json" with {
	type: "json",
};
import type { Entry, ReaderData } from "./library";
import { reviewAt } from "./library";

export type Candidate = {
	id: string;
	book: string;
	genre: string;
	author: string;
	topic: string;
};
export type Profile = {
	genres: readonly string[];
	likes: readonly string[];
	preferred: readonly string[];
	avoided: readonly string[];
	// Oldest first. Guest requests include only public idea IDs.
	recent?: readonly string[];
	data?: ReaderData;
};
const pools = ["active", "preferred", "related", "explore", "recall"] as const;
type Pool = (typeof pools)[number];
const cold = { active: 0, preferred: 80, related: 10, explore: 10, recall: 0 };
const warm = { active: 50, preferred: 25, related: 10, explore: 10, recall: 5 };
const decay = (at: number, now: number) =>
	2 ** (-Math.max(0, now - at) / (14 * 86400000));
export const weights = {
	skip: -3,
	complete: 2,
	open: 5,
	finish: 7,
	save: 7,
	return: 8,
	like: 10,
	listen: 3,
	recall: 10,
};

function weightedSignals(
	times: Record<string, number> | undefined,
	weight: number,
	now: number,
) {
	if (!times) return 0;
	return Object.values(times).reduce(
		(sum, at) => sum + weight * decay(at, now),
		0,
	);
}

export function interest(
	entry: Entry | undefined,
	liked: boolean,
	now: number,
) {
	const explicit = liked ? weights.like : 0;
	if (!entry) return explicit;
	const recent = decay(entry.at, now);
	const returns = Math.max(0, Object.keys(entry.days).length - 1);
	return (
		explicit +
		weightedSignals(entry.finished, weights.finish, now) +
		weightedSignals(entry.listened, weights.listen, now) +
		weightedSignals(entry.previews, weights.complete, now) +
		recent *
			(entry.skips * weights.skip +
				returns * weights.return +
				(entry.seen.length ? weights.open : 0))
	);
}

export function recentVisits(data: ReaderData) {
	return Object.values(data.history)
		.flatMap((entry) => Object.entries(entry.visits ?? {}))
		.sort((a, b) => a[1] - b[1])
		.map(([id]) => id);
}

type Option = Candidate & { pool: Pool; score: number; order: number };
// A title's rotation and author penalties are shared by all its cards.
// Keep stable score order within each title and pool. At selection time
// only the previous topic can move a lower-ranked card ahead of the first.
type Queue = { book: string; pool: Pool; items: Option[] };
function queues(rows: Option[]) {
	const grouped = new Map<string, Queue>();
	for (const row of rows) {
		const key = row.pool + ":" + row.book;
		let queue = grouped.get(key);
		if (!queue) {
			queue = { book: row.book, pool: row.pool, items: [] };
			grouped.set(key, queue);
		}
		queue.items.push(row);
	}
	for (const { items } of grouped.values())
		items.sort((a, b) => b.score - a.score);
	return Array.from(grouped.values());
}

// A book that is the sole choice in one or more pools (e.g. active
// and recall) can fill at most half the slots when alternatives exist.
// Redistribute excess weight proportionally so blocked pools don't accrue
// unpayable credit and starve smaller pools on subsequent pages.
function rotationWeights(rows: readonly Queue[], targets: typeof warm) {
	const sole = new Map<Pool, string | null>();
	for (const { pool, book } of rows) {
		if (!sole.has(pool)) sole.set(pool, book);
		else if (sole.get(pool) !== book) sole.set(pool, null);
	}
	const allocation = { ...targets };
	const byBook = new Map<string, number>();
	let total = 0;
	for (const [pool, book] of sole) {
		total += allocation[pool];
		if (book !== null)
			byBook.set(book, (byBook.get(book) ?? 0) + allocation[pool]);
	}
	for (const [book, weight] of byBook) {
		const other = total - weight;
		if (!other || weight <= other) continue;
		// Keep scheduled reviews ahead of extra discovery slots for this title.
		const reserved =
			sole.get("recall") === book ? Math.min(other, targets.recall) : 0;
		for (const [pool, title] of sole) {
			if (title !== book) continue;
			allocation[pool] =
				pool === "recall"
					? reserved
					: (targets[pool] * (other - reserved)) / (weight - reserved);
		}
		total = 2 * other;
		break;
	}
	return { allocation, total, available: sole };
}

export function rankPage(
	candidates: readonly Candidate[],
	profile: Profile,
	now: number,
	delivered: readonly string[] = [],
	carry: Record<string, number> = {},
) {
	const data = profile.data;
	const likes = new Set(profile.likes);
	const saved = new Set(data?.saved);
	const likedIdeas = new Set(data?.ideaLikes);
	const samples = new Set(data?.taste.samples);
	const avoided = new Set(profile.avoided);
	const frequent = new Set(profile.preferred);
	const preferred = new Set(profile.genres);
	const byId = new Map(candidates.map((c) => [c.id, c]));
	for (const id of likedIdeas) {
		const row = byId.get(id);
		if (row) likes.add(row.book);
	}
	const signals = new Map<string, number>();
	const topics = new Map<string, number>();
	const authors = new Set<string>();
	const known = new Set<string>(preferred);
	const active = new Set<string>();
	const recent = profile.recent ?? (data ? recentVisits(data) : []);
	const seen = new Set(recent);
	const counts = new Map<string, number>();
	// Count recent selections only for rotation. They never become reading activity.
	for (const id of delivered.slice(-30)) {
		const row = byId.get(id);
		if (row) counts.set(row.book, (counts.get(row.book) ?? 0) + 1);
	}
	for (const entry of Object.values(data?.history ?? {})) {
		seen.add(entry.last);
		for (const key of entry.seen) seen.add(key.split(":")[0]!);
		for (const events of [entry.finished, entry.listened, entry.previews]) {
			if (!events) continue;
			for (const id of Object.keys(events)) seen.add(id);
		}
		const last = byId.get(entry.last);
		if (last && entry.skips)
			topics.set(
				last.topic,
				(topics.get(last.topic) ?? 0) +
					weights.skip * entry.skips * decay(entry.at, now),
			);
	}
	for (const row of byId.values()) {
		if (!signals.has(row.book)) {
			const score =
				interest(data?.history[row.book], likes.has(row.book), now) +
				(frequent.has(row.book) ? weights.open : 0) +
				(avoided.has(row.book) ? weights.skip * 2 : 0);
			signals.set(row.book, score);
			if (score >= 1 || likes.has(row.book)) active.add(row.book);
		}
		if (saved.has(row.id)) active.add(row.book);
		if (samples.has(row.id) || saved.has(row.id)) {
			topics.set(
				row.topic,
				(topics.get(row.topic) ?? 0) +
					(saved.has(row.id) ? weights.save : weights.complete),
			);
			preferred.add(row.genre);
		}
	}
	for (const row of byId.values()) {
		if (active.has(row.book)) {
			if (row.author !== "Riffle") authors.add(row.author);
			known.add(row.genre);
		}
		if (preferred.has(row.genre)) known.add(row.genre);
	}
	// Reviewed targets can bridge genres even when the two ideas use
	// different topic labels. Only current catalog members can be selected.
	const related = new Set<string>();
	for (const [source, [target]] of Object.entries(connections)) {
		const origin = byId.get(source);
		if (origin && target && active.has(origin.book)) related.add(target);
	}
	const weightsByPool = active.size ? warm : cold;
	const balance: Record<string, number> = { ...carry };
	const exclude = new Set(delivered);
	// Exhaust fresh inventory across all genres before relaxing soft
	// dislikes, then return to familiar cards. Never mix tiers for spacing.
	const fresh: Option[] = [],
		avoidedIdeas: Option[] = [],
		revisits: Option[] = [];
	const recency = new Map(recent.map((id, i) => [id, i]));
	for (const row of byId.values()) {
		if (exclude.has(row.id)) continue;
		const entry = data?.history[row.book];
		const finished = entry?.finished[row.id];
		const attempt = entry?.attempts[row.id];
		const due = now >= reviewAt(finished, attempt);
		const topic = topics.get(row.topic) ?? 0;
		const pool: Pool = due
			? "recall"
			: active.has(row.book)
				? "active"
				: preferred.has(row.genre)
					? "preferred"
					: related.has(row.id) ||
							authors.has(row.author) ||
							topic > 0 ||
							known.has(row.genre)
						? "related"
						: "explore";
		const repeat = !due && seen.has(row.id);
		const suppressed =
			!due &&
			!likes.has(row.book) &&
			(avoided.has(row.book) || topic <= weights.skip * 2);
		const target = repeat ? revisits : suppressed ? avoidedIdeas : fresh;
		// Keep accumulated engagement comparable to a few rotation penalties.
		const score =
			Math.min(weights.like, signals.get(row.book) ?? 0) +
			(related.has(row.id) ? weights.open : 0) +
			Math.min(weights.save, topic) +
			(saved.has(row.id) ? weights.save : 0) +
			(attempt && attempt.outcome !== "skip" ? weights.recall : 0) -
			(repeat
				? 12 * ((recency.get(row.id) ?? 0) / Math.max(1, recent.length))
				: 0);
		target.push({ ...row, pool, score, order: target.length });
	}
	const picks: { id: string; pool: Pool }[] = [];
	let last = byId.get(delivered.at(-1) ?? recent.at(-1) ?? "");
	const tiers = [fresh, avoidedIdeas, revisits];
	let options: Queue[] = [];
	while (picks.length < 15) {
		while (!options.length && tiers.length) options = queues(tiers.shift()!);
		if (!options.length) break;
		const { allocation, total, available } = rotationWeights(
			options,
			weightsByPool,
		);
		const rotate = options.some(
			(row) => row.book !== last?.book && (!total || allocation[row.pool] > 0),
		);
		const best = new Map<Pool, { queue: Queue; row: Option; score: number }>();
		for (const queue of options) {
			if (rotate && queue.book === last?.book) continue;
			const penalty = (counts.get(queue.book) ?? 0) * 4;
			for (const row of queue.items) {
				const current = best.get(row.pool);
				const base = row.score - penalty;
				if (current && base < current.score) break;
				const score =
					base -
					(last?.topic === row.topic ? 3 : 0) -
					(last?.author === row.author ? 100 : 0);
				if (
					!current ||
					score > current.score ||
					(score === current.score && row.order < current.row.order)
				)
					best.set(row.pool, { queue, row, score });
				if (last?.topic !== row.topic) break;
			}
		}
		let selected: Pool | undefined;
		let priority = -Infinity;
		for (const p of pools) {
			if (!available.has(p)) {
				balance[p] = 0;
				continue;
			}
			const share = total ? allocation[p] / total : 1 / available.size;
			if (!share) continue;
			balance[p] = (balance[p] ?? 0) + share;
			const candidate = best.get(p);
			if (!candidate) continue;
			const top = candidate.row;
			const value = balance[p] - (last?.author === top.author ? 0.1 : 0);
			if (value > priority) {
				priority = value;
				selected = p;
			}
		}
		if (!selected) break;
		const { queue, row: next } = best.get(selected)!;
		queue.items.splice(queue.items.indexOf(next), 1);
		if (!queue.items.length) options.splice(options.indexOf(queue), 1);
		balance[selected] = (balance[selected] ?? 0) - 1;
		counts.set(next.book, (counts.get(next.book) ?? 0) + 1);
		picks.push({ id: next.id, pool: selected });
		last = next;
	}
	return { picks, balance };
}
