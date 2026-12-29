import { z } from "zod";
import {
	allStories,
	isPrepared,
	storyEdition,
	type Story,
	type PreparedStory,
} from "./fixtures/catalog";
import { schema, tasteSchema, volumeOffset, attempt } from "./librarySchema";
import {
	lastReadAt,
	reviewAt,
	record,
	toggle,
	type ReaderData,
} from "./library";
export function syncCatalog(stories: readonly Story[]) {
	const byIdea = new Map<string, Story>();
	const books = new Map<string, Story>();
	const editions = new Map<string, Story[]>();
	for (const story of stories) {
		byIdea.set(story.id, story);
		books.set(story.bookId, story);
		const edition = storyEdition(story);
		const siblings = editions.get(edition);
		if (siblings) siblings.push(story);
		else editions.set(edition, [story]);
	}
	return { byIdea, books, editions };
}
type SyncCatalog = ReturnType<typeof syncCatalog>;
export type GuestIdea =
	Story | Pick<PreparedStory, "bookId" | "credit" | "blockCount">;
type GuestCatalog = {
	byIdea: ReadonlyMap<string, GuestIdea>;
	books: Pick<ReadonlySet<string>, "has">;
};
function blockCount(story: GuestIdea) {
	return "blockCount" in story ? story.blockCount : story.passage.en.length;
}

export const catalogId = z
	.string()
	.max(80)
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const time = z.int().nonnegative();
const meta = { id: z.uuid(), visit: z.uuid(), version: z.literal(1), at: time };
const ref = { ...meta, idea: catalogId, edition: catalogId };
// Parse persisted events independently of today’s visible catalog. Only the server
// can decide whether an offline event is still authorized.
export const eventInput = z.discriminatedUnion("kind", [
	z.strictObject({
		...ref,
		kind: z.enum(["visit", "skip", "listen", "complete"]),
	}),
	z.strictObject({ ...ref, kind: z.literal("mode") }),
	z.strictObject({
		...ref,
		kind: z.literal("exposure"),
		blocks: z.array(z.int().nonnegative()).max(64),
		volume: z
			.strictObject({
				position: z.int().min(0).max(49999),
				offset: volumeOffset,
				read: z
					.array(
						z.tuple([z.int().min(0).max(49999), z.int().min(1).max(96000)]),
					)
					.max(24),
			})
			.optional(),
		context: z.boolean(),
		ms: z.number().positive().max(1000),
		day: z.string().regex(/^\d{4}-\d{1,2}-\d{1,2}$/),
	}),
	z.strictObject({
		...ref,
		kind: z.literal("position"),
		paragraph: z.int().positive(),
	}),
	z.strictObject({ ...ref, kind: z.literal("recall"), attempt }),
	z.strictObject({ ...meta, kind: z.literal("taste"), taste: tasteSchema }),
	z.strictObject({
		...meta,
		kind: z.enum(["likes", "ideaLikes", "saved"]),
		key: catalogId,
		enabled: z.boolean(),
	}),
]);
export type ReaderEvent = z.infer<typeof eventInput>;
export function allowsEvent(
	event: ReaderEvent,
	{ byIdea, books }: SyncCatalog,
	retainedSamples?: ReadonlySet<string>,
) {
	if (event.kind === "taste")
		return event.taste.samples.every(
			(key) => byIdea.has(key) || retainedSamples?.has(key),
		);
	if ("key" in event)
		return event.kind === "likes"
			? books.has(event.key)
			: byIdea.has(event.key);
	const story = byIdea.get(event.idea);
	if (!story || storyEdition(story) !== event.edition) return false;
	if (event.kind === "position")
		return story.credit === "Original" && event.paragraph <= blockCount(story);
	if (event.kind === "exposure")
		return event.volume
			? isPrepared(story) &&
					story.access === "complete" &&
					(!event.context || event.volume.read.length > 0) &&
					!event.blocks.length
			: event.blocks.every((i) => i < blockCount(story));
	return true;
}
export const eventSchema = eventInput.refine((event) =>
	allowsEvent(event, syncCatalog(allStories)),
);
const anchors = z.record(
	catalogId,
	z.strictObject({ id: catalogId, paragraph: z.int().positive(), at: time }),
);
export const snapshotSchema = z.object({
	revision: time,
	epoch: time,
	data: schema,
	positions: anchors,
	modes: anchors,
});
export type Snapshot = z.infer<typeof snapshotSchema>;
export function applyEvent(
	state: Snapshot,
	event: ReaderEvent,
	catalog?: SyncCatalog,
): Snapshot {
	const { data } = state;
	const withData = (next: ReaderData) => ({ ...state, data: next });
	if (event.kind === "taste") {
		// Offline preference updates must not undo steps learned on another device.
		const previous = data.taste.walkthrough;
		const taste = previous
			? {
					...event.taste,
					walkthrough: [
						...new Set([...previous, ...(event.taste.walkthrough ?? [])]),
					],
				}
			: event.taste;
		const stage = data.taste.accountTour;
		if (stage !== undefined && (taste.accountTour ?? 0) < stage)
			return withData({ ...data, taste: { ...taste, accountTour: stage } });
		return withData({ ...data, taste });
	}
	if ("key" in event) {
		const values = data[event.kind] ?? [];
		return values.includes(event.key) === event.enabled
			? state
			: withData({ ...data, [event.kind]: toggle(values, event.key) });
	}
	const story = catalog
		? catalog.byIdea.get(event.idea)
		: allStories.find((s) => s.id === event.idea);
	if (!story || storyEdition(story) !== event.edition) return state;
	const book = story.bookId;
	const entry = data.history[book];
	if (event.kind === "position" || event.kind === "mode") {
		const key = event.kind === "mode" ? "modes" : "positions";
		const previous = state[key][book];
		if (previous && previous.at > event.at) return state;
		const position = {
			id: story.id,
			at: event.at,
			paragraph: event.kind === "position" ? event.paragraph : 1,
		};
		return { ...state, [key]: { ...state[key], [book]: position } };
	}
	if (event.kind === "recall") {
		if (!entry?.finished[story.id]) return state;
		const prior = entry.attempts[story.id];
		if (prior && event.attempt.delay < reviewAt(0, prior)) return state;
		const attempts = { ...entry.attempts, [story.id]: event.attempt };
		return withData({
			...data,
			history: { ...data.history, [book]: { ...entry, attempts } },
		});
	}
	const next = record(
		data,
		story,
		event,
		event.at,
		isPrepared(story) ? catalog?.editions.get(event.edition) : undefined,
	);
	if (next === data) return state;
	const changed = next.history[book];
	if (changed && entry && entry.at > event.at) {
		changed.at = entry.at;
		changed.last = entry.last;
	}
	return withData(next);
}
function validAnchor(
	byIdea: GuestCatalog["byIdea"],
	book: string,
	value: Snapshot["positions"][string],
	source: boolean,
) {
	const story = byIdea.get(value.id);
	return (
		story?.bookId === book &&
		(!source || story.credit === "Original") &&
		value.paragraph <= blockCount(story)
	);
}
export function allowsGuest(
	{ data, positions, modes }: Snapshot,
	{ byIdea, books }: GuestCatalog,
) {
	if (
		!data.likes.every((key) => books.has(key)) ||
		![...data.saved, ...(data.ideaLikes ?? []), ...data.taste.samples].every(
			(key) => byIdea.has(key),
		)
	)
		return false;
	const latest = Date.now() + 60000;
	for (const [book, entry] of Object.entries(data.history)) {
		for (const times of [entry.visits, entry.listened, entry.previews]) {
			if (!times) continue;
			for (const [idea, at] of Object.entries(times))
				if (at > latest || byIdea.get(idea)?.bookId !== book) return false;
		}
		if (byIdea.get(entry.last)?.bookId !== book) return false;
		if (
			!entry.seen.every((key) => {
				const [idea, num] = key.split(":");
				const paragraph = Number(num);
				const story = byIdea.get(idea ?? "");
				return (
					story?.bookId === book &&
					Number.isInteger(paragraph) &&
					paragraph > 0 &&
					paragraph <= blockCount(story) &&
					key === idea + ":" + paragraph
				);
			})
		)
			return false;
		if (
			!Object.keys(entry.finished).every(
				(key) => byIdea.get(key)?.bookId === book,
			)
		)
			return false;
		if (
			!Object.keys(entry.attempts).every(
				(key) =>
					entry.finished[key] !== undefined && byIdea.get(key)?.bookId === book,
			)
		)
			return false;
		if (
			Object.entries(entry.days).some(
				([day, ms]) =>
					!/^\d{4}-\d{1,2}-\d{1,2}$/.test(day) || ms < 0 || ms > 86400000,
			)
		)
			return false;
	}
	return (
		Object.entries(positions).every(([k, v]) =>
			validAnchor(byIdea, k, v, true),
		) &&
		Object.entries(modes).every(([k, v]) => validAnchor(byIdea, k, v, false))
	);
}
export const guestSchema = snapshotSchema.refine((snapshot) =>
	allowsGuest(snapshot, syncCatalog(allStories)),
);
export function mergeGuest(
	account: Snapshot,
	guest: Snapshot,
	choice: "account" | "guest",
): Snapshot {
	const history = { ...guest.data.history, ...account.data.history };
	for (const [book, left] of Object.entries(guest.data.history)) {
		const right = account.data.history[book];
		if (!right) continue;
		const days = { ...right.days };
		for (const [day, ms] of Object.entries(left.days))
			days[day] = Math.max(days[day] ?? 0, ms);
		const merged = {
			...(left.at > right.at ? left : right),
			seen: [...new Set([...left.seen, ...right.seen])],
			skips: Math.max(left.skips, right.skips),
			attempts: { ...left.attempts, ...right.attempts },
			finished: { ...left.finished, ...right.finished },
			completed: right.completed ?? left.completed,
			days,
		};
		const readTimes = [left, right]
			.filter(
				(entry) =>
					entry.readAt !== undefined ||
					entry.volume ||
					entry.seen.length ||
					entry.completed,
			)
			.map(lastReadAt);
		if (readTimes.length) merged.readAt = Math.max(...readTimes);
		const position =
			(choice === "guest" ? left.volume : right.volume) ??
			left.volume ??
			right.volume;
		if (position) {
			merged.volume = {
				...position,
				weights: {
					...(left.volume?.edition === position.edition
						? left.volume.weights
						: {}),
					...(right.volume?.edition === position.edition
						? right.volume.weights
						: {}),
				},
			};
		}
		for (const key of ["visits", "listened", "previews"] as const) {
			if (!left[key] && !right[key]) continue;
			const times = { ...right[key] };
			for (const [id, at] of Object.entries(left[key] ?? {}))
				times[id] =
					key === "visits"
						? Math.max(times[id] ?? at, at)
						: Math.min(times[id] ?? at, at);
			merged[key] = times;
		}
		history[book] = merged;
	}
	const first = choice === "guest" ? guest : account;
	const second = choice === "guest" ? account : guest;
	return {
		...account,
		positions: { ...second.positions, ...first.positions },
		modes: { ...second.modes, ...first.modes },
		data: {
			history,
			taste: account.revision === 0 ? guest.data.taste : account.data.taste,
			likes: [...new Set([...account.data.likes, ...guest.data.likes])],
			ideaLikes: [
				...new Set([
					...(account.data.ideaLikes ?? []),
					...(guest.data.ideaLikes ?? []),
				]),
			],
			saved: [...new Set([...account.data.saved, ...guest.data.saved])],
		},
	};
}
