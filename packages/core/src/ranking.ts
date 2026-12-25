import { reviewAt } from "./library";
import type { Entry, ReaderData } from "./library";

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

type Option = Candidate & { pool: Pool; score: number; deferred: boolean };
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
	const samples = new Set(data?.taste.samples);
	const avoided = new Set(profile.avoided);
	const frequent = new Set(profile.preferred);
	const preferred = new Set(profile.genres);
	const byId = new Map(candidates.map((c) => [c.id, c]));
	const signals = new Map<string, number>();
	const topics = new Map<string, number>();
	const authors = new Set<string>();
	const known = new Set<string>(preferred);
	const active = new Set<string>();
	const seen = new Set<string>();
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
	const weightsByPool = active.size ? warm : cold;
	const balance: Record<string, number> = { ...carry };
	const exclude = new Set(delivered);
	const options: Option[] = [];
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
					: authors.has(row.author) || topic > 0 || known.has(row.genre)
						? "related"
						: "explore";
		const score =
			(signals.get(row.book) ?? 0) +
			topic +
			(saved.has(row.id) ? weights.save : 0) +
			(attempt && attempt.outcome !== "skip" ? weights.recall : 0);
		options.push({
			...row,
			pool,
			score,
			deferred:
				!due &&
				(seen.has(row.id) ||
					(!likes.has(row.book) &&
						(avoided.has(row.book) || topic <= weights.skip * 2))),
		});
	}
	const picks: { id: string; pool: Pool }[] = [];
	let last = byId.get(delivered.at(-1) ?? "");
	while (picks.length < 15 && options.length) {
		const fresh = options.some((c) => !c.deferred);
		const best = new Map<Pool, { index: number; score: number }>();
		for (const [index, row] of options.entries()) {
			if (fresh && row.deferred) continue;
			const score =
				row.score -
				(counts.get(row.book) ?? 0) * 4 -
				(last?.book === row.book
					? 1000
					: last?.author === row.author
						? 100
						: 0);
			if (score > (best.get(row.pool)?.score ?? -Infinity))
				best.set(row.pool, { index, score });
		}
		const total = pools.reduce(
			(sum, p) => sum + (best.has(p) ? weightsByPool[p] : 0),
			0,
		);
		let selected: Pool | undefined;
		let priority = -Infinity;
		for (const p of pools) {
			const candidate = best.get(p);
			if (!candidate) {
				balance[p] = 0;
				continue;
			}
			const share = total ? weightsByPool[p] / total : 1 / best.size;
			if (!share) continue;
			balance[p] = (balance[p] ?? 0) + share;
			// Borrow one slot to break adjacency, repaying the pool on later turns.
			const top = options[candidate.index]!;
			const value =
				balance[p] -
				(last?.book === top.book
					? 0.35
					: last?.author === top.author
						? 0.1
						: 0);
			if (value > priority) {
				priority = value;
				selected = p;
			}
		}
		if (!selected) break;
		const [next] = options.splice(best.get(selected)!.index, 1);
		if (!next) break;
		balance[selected] = (balance[selected] ?? 0) - 1;
		counts.set(next.book, (counts.get(next.book) ?? 0) + 1);
		picks.push({ id: next.id, pool: selected });
		last = next;
	}
	return { picks, balance };
}
