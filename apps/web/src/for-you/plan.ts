import { isPrepared, type Story } from "@riffle/core/catalog";
import { dayKey, rank, labelsFor, type ReaderData } from "@riffle/core/library";
import {
	candidates,
	related,
	selectedStep,
	type Step,
	type Suggestion,
} from "@riffle/core/weekly";
import { startOf } from "../profile/calendar";

export type Reading = { kind: "start" | "resume" | "related"; story: Story };
export function readingReason({ kind, story }: Reading, data: ReaderData) {
	if (kind === "resume") return "Pick up where you left off.";
	if (kind === "related") return "Connected to a passage you finished.";
	if (data.saved.includes(story.id)) return "From your saved ideas.";
	if (data.likes.includes(story.bookId)) return "From a book you liked.";
	if (labelsFor(story).some((label) => data.taste.genres.includes(label)))
		return "Matches your reading interests.";
}

type Day = {
	date: Date;
	history: { story: Story; ms: number }[];
	reading?: Reading;
	review?: Story;
	suggestion?: Suggestion;
};

export function readingPlan(
	data: ReaderData,
	stories: readonly Story[],
	today: Date,
	choice?: Suggestion,
) {
	const monday = startOf(today, "Week");
	const current = (today.getDay() + 6) % 7;
	const days = Array.from({ length: 7 }, (_, i): Day => {
		const date = new Date(monday);
		date.setDate(date.getDate() + i);
		return { date, history: [] };
	});
	const books = new Map(stories.map((s) => [s.bookId, s]));
	for (const [id, entry] of Object.entries(data.history)) {
		const book = books.get(id);
		if (!book) continue;
		for (const day of days) {
			const ms = entry.days[dayKey(day.date)];
			if (ms && ms > 0) day.history.push({ story: book, ms });
		}
	}
	const groups = candidates(data, stories, today);
	const { reviews, bookmarks, connections } = groups;
	const eligible = [...reviews, ...bookmarks, ...connections];
	const reserved = new Set<string>();
	function assign(day: Day, step: Step, suggestion: Suggestion) {
		if (step.kind === "review") day.review = step.story;
		else day.reading = { kind: step.kind, story: step.story };
		day.suggestion = suggestion;
		reserved.add(step.story.id);
	}
	if (choice?.schedule?.length) {
		for (const slot of choice.schedule) {
			const day = days[slot.day];
			const step = selectedStep(eligible, slot);
			if (
				day &&
				slot.day >= current &&
				step &&
				!day.suggestion &&
				!reserved.has(slot.idea)
			)
				assign(day, step, slot);
		}
	} else {
		const picked = selectedStep(groups.steps, choice);
		if (choice && picked) assign(days[current]!, picked, choice);
	}
	// New readers start with their saved passages, then a mix of preferred books.
	const saved = new Set(data.saved);
	const fresh = rank(
		stories.filter(
			(s) =>
				!data.history[s.bookId]?.completed &&
				data.history[s.bookId]?.finished[s.id] === undefined &&
				s.access === "complete",
		),
		data.taste,
		data.likes,
	).sort((a, b) => Number(saved.has(b.id)) - Number(saved.has(a.id)));
	const queue: Reading[] = [];
	const queuedBooks = new Set(
		days.flatMap((d) => (d.reading ? [d.reading.story.bookId] : [])),
	);
	for (const item of [
		...bookmarks,
		...connections,
		...fresh.map((story) => ({ story, kind: "start" as const })),
	]) {
		if (item.kind === "review" || queuedBooks.has(item.story.bookId)) continue;
		queue.push({ kind: item.kind, story: item.story });
		queuedBooks.add(item.story.bookId);
	}
	// Rotate only fresh suggestions so tomorrow's planned start stays put
	// across midnight. Keep bookmarks, connections and saved ideas in front.
	const index = queue.findIndex(
		(r) => r.kind === "start" && !saved.has(r.story.id),
	);
	if (index >= 0) {
		const rotation = current % (queue.length - index);
		queue.push(...queue.splice(index, rotation));
	}
	const remaining = reviews.filter((r) => !reserved.has(r.story.id));
	for (const day of days.slice(current)) {
		const read = day.reading ? undefined : queue.shift();
		if (read) day.reading = read;
		if (!day.review) {
			const review = remaining.shift();
			if (review) day.review = review.story;
		}
	}
	const connection = connections[0]?.story;
	const source =
		connection &&
		stories.find(
			(s) =>
				data.history[s.bookId]?.finished[s.id] !== undefined &&
				related(s, stories)?.story.id === connection.id,
		);
	const pair = source && related(source, stories);
	return {
		days,
		current,
		alternative: queue[0]?.story,
		connection: source && pair ? { source, ...pair } : undefined,
	};
}

// The catalog records the character count of the cited passage, not a full chapter.
export function estimate(story: Story) {
	const characters = isPrepared(story)
		? story.weight
		: story.passage.en.join(" ").length;
	return Math.max(1, Math.ceil(characters / 1250));
}
