import { isPrepared, type Story } from "./fixtures/catalog";
import connections from "../../../catalog/related.json" with { type: "json" };
import { dayKey, lastReadAt, reviewAt, type ReaderData } from "./library";

const reviewed = new Map<string, string[]>(Object.entries(connections));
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
export type Suggestion = { idea: string; kind: Step["kind"]; reason: string };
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
export function weekly(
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
	// A remote choice can only break ties inside the current priority group.
	const options = due.length
		? due.sort((a, b) => a.at - b.at)
		: (resume.length ? resume : connected).sort((a, b) => b.at - a.at);
	const steps = options
		.filter((s, i) => options.findIndex((o) => o.story.id === s.story.id) === i)
		.slice(0, 5);
	return { ms, active: days.size, steps };
}
