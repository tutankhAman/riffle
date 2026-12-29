import { dayKey, type Activity, type ReaderData } from "@riffle/core/library";
import { allStories, storyEdition, type Story } from "@riffle/core/catalog";
import type { ReaderEvent } from "@riffle/core/sync";

let visit = crypto.randomUUID();
export function metadata() {
	return {
		id: crypto.randomUUID(),
		version: 1 as const,
		visit,
		at: Date.now(),
	};
}
export function reference(story: Story) {
	return { ...metadata(), idea: story.id, edition: storyEdition(story) };
}
export function fromActivity(story: Story, event: Activity): ReaderEvent {
	if (event.kind === "visit") visit = crypto.randomUUID();
	const ref = reference(story);
	return event.kind === "exposure"
		? { ...ref, ...event, day: dayKey(new Date(ref.at)) }
		: { ...ref, ...event };
}
export function changes(before: ReaderData, after: ReaderData) {
	const events: ReaderEvent[] = [];
	if (before.taste !== after.taste)
		events.push({ ...metadata(), kind: "taste", taste: after.taste });
	for (const kind of ["likes", "ideaLikes", "saved"] as const) {
		if (before[kind] === after[kind]) continue;
		const previous = before[kind] ?? [];
		const next = after[kind] ?? [];
		for (const key of new Set([...previous, ...next])) {
			const enabled = next.includes(key);
			if (enabled !== previous.includes(key))
				events.push({ ...metadata(), kind, key, enabled });
		}
	}
	if (before.history !== after.history) {
		for (const story of allStories) {
			const attempt = after.history[story.bookId]?.attempts[story.id];
			if (
				attempt &&
				before.history[story.bookId]?.attempts[story.id]?.delay !==
					attempt.delay
			)
				events.push({ ...reference(story), kind: "recall", attempt });
		}
	}
	return events;
}
