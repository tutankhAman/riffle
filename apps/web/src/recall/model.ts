import type { Story } from "@riffle/core/catalog";
import type { Outcome, ReaderData } from "@riffle/core/library";
import { attempt } from "@riffle/core/librarySchema";

import { prompts } from "./samples";
import { scheduled } from "./schedule";

export { prompts, sampleRecall } from "./samples";
export { due, nextReview } from "./schedule";

export function assess(story: Story, text: string) {
	const answer = text.normalize();
	const p = prompts[story.id];
	if (!p?.idea.test(answer)) return "uncertain";
	return p.detail.test(answer) ? "success" : "partial";
}

export function complete(
	data: ReaderData,
	story: Story,
	outcome: Outcome,
	now: number,
): ReaderData {
	const entry = data.history[story.bookId];
	const at = scheduled(data, story);
	const read = entry?.finished[story.id];
	if (!entry || read === undefined || at > now) return data;
	const attempts = {
		...entry.attempts,
		[story.id]: attempt.parse({ outcome, delay: now - read }),
	};
	return {
		...data,
		history: { ...data.history, [story.bookId]: { ...entry, attempts } },
	};
}
export function statistics(data: ReaderData) {
	const groups = ["Under a day", "A day or more"].map((label) => ({
		label,
		assessed: 0,
		success: 0,
	}));
	let skipped = 0,
		uncertain = 0,
		assessed = 0;
	for (const entry of Object.values(data.history)) {
		for (const attempt of Object.values(entry.attempts)) {
			if (attempt.outcome === "skip") skipped++;
			else if (attempt.outcome === "uncertain") uncertain++;
			else {
				const group = groups[attempt.delay < 86400000 ? 0 : 1];
				if (group) {
					group.assessed++;
					if (attempt.outcome === "success") group.success++;
				}
				assessed++;
			}
		}
	}
	return { groups, skipped, uncertain, assessed };
}

// Preserve internal punctuation (for example, a decimal point) and negations.
function normalize(text: string) {
	return text
		.normalize()
		.toLowerCase()
		.trim()
		.replace(/\s+/gu, " ")
		.replace(/[.!?।]$/u, "");
}

export function matchesReference(answer: string, reference: string) {
	const target = normalize(reference);
	return target.length > 0 && normalize(answer) === target;
}
