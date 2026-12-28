import { narrationLocales, readerVoiceIds } from "./languages";
import { explored, paragraphRanges, progress } from "./progress";
import { z } from "zod";
import {
	bookOrder,
	isPrepared,
	type Story,
	type FixtureStory,
} from "./fixtures/catalog";

export const genres = [
	"Psychology",
	"Philosophy",
	"Self-improvement",
	"Money and business",
	"Fiction",
	"Mystery and thriller",
	"Romance",
	"Science and curiosity",
] as const;
export type Genre = (typeof genres)[number];
const slugs = [
	"psychology",
	"philosophy",
	"self-improvement",
	"business",
	"fiction",
	"mystery",
	"romance",
	"science",
];
export function displayGenre(slug: string): Genre {
	const genre = genres[slugs.indexOf(slug)];
	if (!genre) throw Error("Unknown genre");
	return genre;
}
export function labelsFor(story: Story): readonly Genre[] {
	return isPrepared(story) ? [displayGenre(story.genre)] : topics[story.bookId];
}
const topics: Record<FixtureStory["bookId"], readonly Genre[]> = {
	crow: ["Philosophy", "Self-improvement", "Science and curiosity"],
	tide: ["Fiction", "Mystery and thriller"],
	ledger: ["Mystery and thriller", "Fiction"],
	station: ["Fiction"],
	power: ["Psychology", "Money and business"],
};
export const tasteSchema = z.object({
	genres: z.array(z.enum(genres)),
	samples: z.array(z.string()),
	hindi: z.boolean(),
	narrateHindi: z.boolean().default(false),
	discoverLocale: z.enum(narrationLocales).optional(),
	narrationLocale: z.enum(narrationLocales).optional(),
	readerVoice: z.enum(readerVoiceIds).optional(),
	large: z.boolean(),
	introduced: z.boolean(),
});
export type Taste = z.infer<typeof tasteSchema>;
export function defaults(): Taste {
	return {
		genres: [],
		samples: [],
		hindi: false,
		narrateHindi: false,
		large: false,
		introduced: false,
	};
}
export const attempt = z
	.object({
		outcome: z.enum(["skip", "uncertain", "partial", "incorrect", "success"]),
		delay: z.number().nonnegative(),
		incorrect: z.boolean().optional(),
	})
	.transform(({ outcome, delay, incorrect }) => {
		// Older clients accept partial as assessed but unsuccessful and ignore
		// extra fields. Normalize early snapshots and new events on the same path.
		if (outcome === "incorrect" || (outcome === "partial" && incorrect)) {
			return { outcome: "partial" as const, delay, incorrect: true };
		}
		return { outcome, delay };
	});
// Store the latest elapsed time from the original read, never a transcript.
export function reviewAt(
	read: number | undefined,
	previous?: z.output<typeof attempt>,
) {
	if (read === undefined || previous?.outcome === "skip") return Infinity;
	if (!previous) return read + 30000;
	const interval = previous.incorrect
		? 10 * 60000
		: previous.outcome === "success"
			? 7 * 86400000
			: 86400000;
	return read + previous.delay + interval;
}
export type Outcome = z.input<typeof attempt>["outcome"];
const firstByIdea = z.record(z.string(), z.int().nonnegative()).optional();
// Browser ranges use UTF-16 offsets. Source blocks contain at most 96,000 code points.
export const volumeOffset = z.int().min(0).max(192000).optional();
const historySchema = z.object({
	last: z.string(),
	at: z.number(),
	readAt: z.number().optional(),
	skips: z.number(),
	listened: firstByIdea,
	previews: firstByIdea,
	seen: z.array(z.string()),
	volume: z
		.object({
			edition: z.string().max(80),
			at: z.int().nonnegative(),
			position: z.int().min(0).max(49999),
			offset: volumeOffset,
			weights: z.record(
				z.string().regex(/^(0|[1-9]\d{0,4})$/),
				z.int().min(1).max(96000),
			),
		})
		.optional(),
	attempts: z.record(z.string(), attempt).default({}),
	finished: z.record(z.string(), z.number()),
	days: z.record(z.string(), z.number()),
	completed: z.number().nullable(),
});
export type Entry = z.infer<typeof historySchema>;
// Older histories only recorded the last interaction outside the full reader.
export function lastReadAt(entry: Entry | undefined) {
	if (!entry) return 0;
	return (
		entry.readAt ??
		entry.volume?.at ??
		(entry.seen.length || entry.completed || Object.keys(entry.finished).length
			? entry.at
			: 0)
	);
}
export const schema = z.object({
	taste: tasteSchema,
	likes: z.array(z.string()),
	saved: z.array(z.string()),
	history: z.record(z.string(), historySchema),
});
export type ReaderData = z.infer<typeof schema>;
export function empty(): ReaderData {
	return { taste: defaults(), likes: [], saved: [], history: {} };
}
export function toggle(values: string[], id: string) {
	return values.includes(id)
		? values.filter((item) => item !== id)
		: [...values, id];
}
export function rank(
	stories: readonly Story[],
	taste: Taste,
	likes: readonly string[],
) {
	const sampleTopics = stories
		.filter((item) => taste.samples.includes(item.id))
		.flatMap((item) => labelsFor(item));
	function score(item: Story) {
		return (
			(likes.includes(item.bookId) ? 6 : 0) +
			(taste.samples.includes(item.id) ? 3 : 0) +
			labelsFor(item).reduce(
				(sum, g) =>
					sum +
					(taste.genres.includes(g) ? 2 : 0) +
					(sampleTopics.includes(g) ? 1 : 0),
				0,
			)
		);
	}
	return [...stories].sort((a, b) => score(b) - score(a));
}

export function metrics(
	story: Story,
	entry: Entry | undefined,
	chapters: readonly Story[] = bookOrder(story),
) {
	if (isPrepared(story)) {
		const seen = new Set(entry?.seen);
		const spans = [];
		let end = 0;
		// Multiple cards can point at one source segment. Credit it when any
		// linked card was read, retaining the individual cards for exploration.
		const sources = new Map<number | string, { start: number; end: number }>();
		const covered = new Set<number | string>();
		const ids: string[] = [];
		for (const member of chapters) {
			if (!isPrepared(member) || member.editionId !== story.editionId) continue;
			ids.push(member.id);
			const key = member.sourceOrdinal ?? member.id;
			let range = sources.get(key);
			if (!range) {
				range = { start: end, end: end + member.weight };
				sources.set(key, range);
				end = range.end;
			}
			if (seen.has(member.id + ":1") && !covered.has(key)) {
				spans.push(range);
				covered.add(key);
			}
		}
		if (entry?.volume?.edition === story.editionId) {
			for (const [key, weight] of Object.entries(entry.volume.weights)) {
				if (covered.has(Number(key))) continue;
				spans.push({ start: end, end: end + weight });
				end += weight;
				covered.add(Number(key));
			}
		}
		return {
			...progress({
				ideas: ids,
				finished: new Set(Object.keys(entry?.finished ?? {})),
				spans,
				total: story.access === "complete" ? story.totalWeight : null,
			}),
			ideas: story.bookSize,
			available: sources.size,
			read: covered.size,
		};
	}

	const ids = chapters.map((item) => item.id);
	const paragraphs = chapters.flatMap((item) =>
		Array.from<string>(item.passage.en),
	);
	const keys = chapters.flatMap((item) =>
		item.passage.en.map((_, i) => item.id + ":" + (i + 1)),
	);
	const ranges = paragraphRanges(paragraphs);
	const source = story.credit === "Original";
	const spans = source
		? ranges.filter((_, i) => entry?.seen.includes(keys[i] ?? ""))
		: [];
	const total =
		source && story.access === "complete" ? (ranges.at(-1)?.end ?? null) : null;
	return {
		...progress({
			ideas: ids,
			finished: new Set(Object.keys(entry?.finished ?? {})),
			spans,
			total,
		}),
		ideas: ids.length,
		available: source ? keys.length : 0,
		read: spans.length,
	};
}
export function dayKey(date: Date) {
	return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
}

export type Activity =
	| { kind: "visit" | "skip" | "listen" | "complete" }
	| {
			kind: "exposure";
			blocks: number[];
			volume?:
				| {
						position: number;
						offset?: number | undefined;
						read: [number, number][];
				  }
				| undefined;
			ms: number;
			context: boolean;
			day?: string;
	  };
export function record(
	data: ReaderData,
	story: Story,
	event: Activity,
	now: number,
	siblings?: readonly Story[],
): ReaderData {
	const previous = data.history[story.bookId];
	const entry: Entry = {
		skips: 0,
		seen: [],
		finished: {},
		attempts: {},
		completed: null,
		days: {},
		...previous,
		last: story.id,
		at: now,
	};
	if (event.kind === "exposure" && (event.volume || event.blocks.length)) {
		entry.readAt = Math.max(previous?.readAt ?? previous?.volume?.at ?? 0, now);
	} else if (
		previous &&
		previous.readAt === undefined &&
		(previous.volume || previous.seen.length || previous.completed)
	) {
		entry.readAt = lastReadAt(previous);
	}
	if (event.kind === "listen" || event.kind === "complete") {
		const key = event.kind === "listen" ? "listened" : "previews";
		const first = entry[key]?.[story.id];
		if (first !== undefined && first <= now) return data;
		entry[key] = { ...entry[key], [story.id]: now };
		if (previous && previous.at > now) {
			entry.at = previous.at;
			entry.last = previous.last;
		}
	}
	if (event.kind === "skip") entry.skips++;
	if (event.kind === "exposure") {
		if (event.volume && isPrepared(story) && story.access === "complete") {
			const old =
				previous?.volume?.edition === story.editionId
					? previous.volume
					: undefined;
			const weights = {
				...old?.weights,
				...Object.fromEntries(event.volume.read),
			};
			const anchor = old && old.at > now ? old : event.volume;
			entry.volume = {
				edition: story.editionId,
				position: anchor.position,
				offset: anchor.offset ?? 0,
				at: Math.max(old?.at ?? 0, now),
				weights,
			};
		}
		const keys = story.passage.en.map((_, i) => story.id + ":" + (i + 1));
		const seen = new Set(entry.seen);
		for (const index of event.blocks) {
			const key = keys[index];
			if (key) seen.add(key);
		}
		entry.seen = [...seen];
		// Reading a card’s continuation explores the idea without crediting
		// the preceding source paragraph, which may be on another page.
		const engaged = event.volume
			? event.volume.read.length > 0
			: explored(keys, seen);
		if (event.context && engaged && !entry.finished[story.id])
			entry.finished = { ...entry.finished, [story.id]: now };
		if (story.credit === "Original") {
			const day = event.day ?? dayKey(new Date(now));
			entry.days = { ...entry.days, [day]: (entry.days[day] ?? 0) + event.ms };
			if (
				!entry.completed &&
				metrics(story, entry, siblings).sourcePercent === 100
			)
				entry.completed = now;
		}
	}
	return { ...data, history: { ...data.history, [story.bookId]: entry } };
}
export function clearHistory(data: ReaderData, bookId?: string): ReaderData {
	const history = { ...data.history };
	if (bookId) delete history[bookId];
	return { ...data, history: bookId ? history : {} };
}

export function summary(
	data: ReaderData,
	books: readonly Story[],
	today: Date,
	windowDays = 30,
) {
	const dayTotals = new Map<string, number>();
	const byGenre = new Map<string, number>();
	const recent = new Set<string>();
	const date = new Date(today);
	for (let i = 0; i < windowDays; i++) {
		recent.add(dayKey(date));
		date.setDate(date.getDate() - 1);
	}
	let total = 0;
	for (const story of books) {
		const entry = data.history[story.bookId];
		if (!entry) continue;
		const labels = labelsFor(story);
		for (const [day, ms] of Object.entries(entry.days)) {
			dayTotals.set(day, (dayTotals.get(day) ?? 0) + ms);
			if (!recent.has(day)) continue;
			total += ms;
			for (const g of labels)
				byGenre.set(g, (byGenre.get(g) ?? 0) + ms / labels.length);
		}
	}
	let streak = 0;
	const cursor = new Date(today);
	if (!dayTotals.get(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
	while (dayTotals.get(dayKey(cursor))) {
		streak++;
		cursor.setDate(cursor.getDate() - 1);
	}
	const dna = [...byGenre]
		.map(([name, ms]) => ({
			name,
			percent: total ? Math.round((ms / total) * 100) : 0,
		}))
		.sort((a, b) => b.percent - a.percent);
	return {
		streak,
		ms: [...dayTotals.values()].reduce((a, b) => a + b, 0),
		dna,
	};
}
