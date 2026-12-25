import { z } from "zod";
import { allStories, type Story } from "./fixtures/catalog";
import {
	schema,
	tasteSchema,
	attempt,
	record,
	toggle,
	type ReaderData,
} from "./library";
const byIdea = new Map<string, Story>(allStories.map((s) => [s.id, s]));
const books = new Set<string>(allStories.map((s) => s.bookId));
const id = z.string().max(80);
const time = z.int().nonnegative();
const meta = { id: z.uuid(), visit: z.uuid(), version: z.literal(1), at: time };
const ref = { ...meta, idea: id, edition: id };
export const eventSchema = z
	.discriminatedUnion("kind", [
		z.strictObject({ ...ref, kind: z.enum(["visit", "skip"]) }),
		z.strictObject({ ...ref, kind: z.literal("mode") }),
		z.strictObject({
			...ref,
			kind: z.literal("exposure"),
			blocks: z.array(z.int().nonnegative()).max(64),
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
			kind: z.enum(["likes", "saved"]),
			key: id,
			enabled: z.boolean(),
		}),
	])
	.refine((event) => {
		if (event.kind === "taste")
			return event.taste.samples.every((key) => byIdea.has(key));
		if ("key" in event)
			return event.kind === "likes"
				? books.has(event.key)
				: byIdea.has(event.key);
		const story = byIdea.get(event.idea);
		if (!story || story.bookId + "-v1" !== event.edition) return false;
		if (event.kind === "position")
			return (
				story.credit === "Original" &&
				event.paragraph <= story.passage.en.length
			);
		if (event.kind === "exposure")
			return event.blocks.every((i) => i < story.passage.en.length);
		return true;
	});
export type ReaderEvent = z.infer<typeof eventSchema>;
const anchors = z.record(
	id,
	z.strictObject({ id, paragraph: z.int().positive(), at: time }),
);
export const snapshotSchema = z.object({
	revision: time,
	epoch: time,
	data: schema,
	positions: anchors,
	modes: anchors,
});
export type Snapshot = z.infer<typeof snapshotSchema>;
export function applyEvent(state: Snapshot, event: ReaderEvent): Snapshot {
	const { data } = state;
	const withData = (next: ReaderData) => ({ ...state, data: next });
	if (event.kind === "taste") return withData({ ...data, taste: event.taste });
	if ("key" in event) {
		const values = data[event.kind];
		return values.includes(event.key) === event.enabled
			? state
			: withData({ ...data, [event.kind]: toggle(values, event.key) });
	}
	const story = byIdea.get(event.idea);
	if (!story) return state;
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
		if (!entry?.finished[story.id] || entry.attempts[story.id]) return state;
		const attempts = { ...entry.attempts, [story.id]: event.attempt };
		return withData({
			...data,
			history: { ...data.history, [book]: { ...entry, attempts } },
		});
	}
	const next = record(data, story, event, event.at);
	const changed = next.history[book];
	if (changed && entry && entry.at > event.at) {
		changed.at = entry.at;
		changed.last = entry.last;
	}
	return withData(next);
}
function validAnchor(
	book: string,
	value: Snapshot["positions"][string],
	source: boolean,
) {
	const story = byIdea.get(value.id);
	return (
		story?.bookId === book &&
		(!source || story.credit === "Original") &&
		value.paragraph <= story.passage.en.length
	);
}
export const guestSchema = snapshotSchema.refine(
	({ data, positions, modes }) => {
		if (
			!data.likes.every((key) => books.has(key)) ||
			![...data.saved, ...data.taste.samples].every((key) => byIdea.has(key))
		)
			return false;
		for (const [book, entry] of Object.entries(data.history)) {
			if (byIdea.get(entry.last)?.bookId !== book) return false;
			if (
				!entry.seen.every((key) => {
					const [idea, num] = key.split(":");
					const story = byIdea.get(idea ?? "");
					return (
						story?.bookId === book &&
						story.passage.en.some(
							(_, i) => key === idea + ":" + (i + 1) && !!num,
						)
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
						entry.finished[key] !== undefined &&
						byIdea.get(key)?.bookId === book,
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
			Object.entries(positions).every(([k, v]) => validAnchor(k, v, true)) &&
			Object.entries(modes).every(([k, v]) => validAnchor(k, v, false))
		);
	},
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
		history[book] = {
			...(left.at > right.at ? left : right),
			seen: [...new Set([...left.seen, ...right.seen])],
			skips: Math.max(left.skips, right.skips),
			attempts: { ...left.attempts, ...right.attempts },
			finished: { ...left.finished, ...right.finished },
			completed: right.completed ?? left.completed,
			days,
		};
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
			saved: [...new Set([...account.data.saved, ...guest.data.saved])],
		},
	};
}
