import { allStories, type Story } from "@riffle/core/catalog";
import { reviewAt, type ReaderData } from "@riffle/core/library";
export function scheduled(data: ReaderData, story: Story) {
	const entry = data.history[story.bookId];
	const read = entry?.finished[story.id];
	return reviewAt(read, entry?.attempts[story.id]);
}
export function nextReview(data: ReaderData, deferred?: ReadonlySet<string>) {
	return Math.min(
		...allStories.map((item) =>
			deferred?.has(item.id) ? Infinity : scheduled(data, item),
		),
	);
}
export function due(
	data: ReaderData,
	now: number,
	deferred?: ReadonlySet<string>,
) {
	const first = nextReview(data, deferred);
	return first <= now
		? allStories.find(
				(item) => !deferred?.has(item.id) && scheduled(data, item) === first,
			)
		: undefined;
}
