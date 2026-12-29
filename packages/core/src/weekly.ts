import { isPrepared, type Story } from "./fixtures/catalog";
import connections from "../../../.catalog-cache/related.json" with {
	type: "json",
};
import { dayKey, lastReadAt, reviewAt, type ReaderData } from "./library";

const reviewed = new Map<string, string[]>(Object.entries(connections));
export function relatedReason(id: string) {
	return reviewed.get(id)?.[1];
}
export function related(story: Story, stories: readonly Story[]) {
	const [id, reason] = reviewed.get(story.id) ?? [];
	if (!id || !reason || !isPrepared(story)) return;
	const other = stories.find((item) => item.id === id);
	if (
		!other ||
		!isPrepared(other) ||
		other.bookId === story.bookId ||
		other.access !== "complete"
	)
		return;
	return { story: other, reason };
}

export const reasons = {
	review: [
		"Try recalling the idea before rereading it.",
		"See which details stayed with you.",
	],
	resume: ["Pick up at your bookmark.", "Continue the chapter you started."],
	related: [
		"Explore a connection in a different book.",
		"See another author’s take on this idea.",
	],
} as const;
export type Step = {
	kind: keyof typeof reasons;
	story: Story;
	at: number;
};
export type Selection = { idea: string; kind: Step["kind"]; reason: string };
export type Suggestion = Selection & {
	schedule?: (Selection & { day: number })[];
};
export function selectedStep(steps: Step[], choice: Suggestion | undefined) {
	return (
		choice &&
		steps.find(
			(s) =>
				s.story.id === choice.idea &&
				s.kind === choice.kind &&
				reasons[s.kind].some((r) => r === choice.reason),
		)
	);
}

// Build local calendar dates, including on 23- and 25-hour days. The Monday
// key deduplicates suggestions, while totals always cover the rolling week.
export function weekOf(today: Date) {
	const monday = new Date(today);
	monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
	return dayKey(monday);
}
export function candidates(
	data: ReaderData,
	stories: readonly Story[],
	today: Date,
	now = today.getTime(),
) {
	const days = new Set<string>();
	const dates = new Set<string>();
	const cursor = new Date(today);
	for (let i = 0; i < 7; i++) {
		dates.add(dayKey(cursor));
		cursor.setDate(cursor.getDate() - 1);
	}
	let ms = 0;
	const counted = new Set<string>();
	const due: Step[] = [],
		resume: Step[] = [],
		connected: Step[] = [];
	for (const story of stories) {
		const entry = data.history[story.bookId];
		if (!entry) continue;
		if (!counted.has(story.bookId)) {
			counted.add(story.bookId);
			for (const key of dates) {
				const time = entry.days[key] ?? 0;
				if (Number.isFinite(time) && time > 0) {
					days.add(key);
					ms += time;
				}
			}
		}
		const read = entry.finished[story.id];
		const at = reviewAt(read, entry.attempts[story.id]);
		if (at <= now) due.push({ kind: "review", story, at });
		const last = lastReadAt(entry);
		if (
			last &&
			!entry.completed &&
			entry.last === story.id &&
			(!entry.volume ||
				(isPrepared(story) && entry.volume.edition === story.editionId))
		)
			resume.push({ kind: "resume", story, at: last });
		if (read !== undefined) {
			const next = related(story, stories)?.story;
			if (next && !data.history[next.bookId]?.finished[next.id])
				connected.push({ kind: "related", story: next, at: read });
		}
	}
	const distinct = (items: Step[]) => {
		const seen = new Set<string>();
		return items.filter(({ story }) => {
			if (seen.has(story.id)) return false;
			seen.add(story.id);
			return true;
		});
	};
	const reviews = distinct(due.sort((a, b) => a.at - b.at));
	const bookmarks = distinct(resume.sort((a, b) => b.at - a.at));
	const connections = distinct(connected.sort((a, b) => b.at - a.at));
	// Keep the original Stats priority and single-choice contract.
	const steps = (
		reviews.length ? reviews : bookmarks.length ? bookmarks : connections
	).slice(0, 5);
	return { ms, active: days.size, steps, reviews, bookmarks, connections };
}

export function weekly(...args: Parameters<typeof candidates>) {
	const { ms, active, steps } = candidates(...args);
	return { ms, active, steps };
}

// Alternate categories so a long review queue cannot crowd out reading slots.
export function planOptions(groups: ReturnType<typeof candidates>) {
	const options: Step[] = [];
	const seen = new Set<string>();
	for (let i = 0; i < 7; i++) {
		for (const group of [
			groups.reviews,
			groups.bookmarks,
			groups.connections,
		]) {
			const step = group[i];
			if (step && !seen.has(step.story.id)) {
				seen.add(step.story.id);
				options.push(step);
				if (options.length === 7) return options;
			}
		}
	}
	return options;
}
