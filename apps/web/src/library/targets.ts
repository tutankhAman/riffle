import { useState, useEffect } from "react";
import { isPrepared, type Story } from "@riffle/core/catalog";
import type { Entry } from "@riffle/core/library";
import { resume, type Position } from "../reader/positions";
export function useResumeTarget(story: Story, entry: Entry | undefined) {
	const volume = entry?.volume;
	const savedVolume =
		isPrepared(story) &&
		story.access === "complete" &&
		volume?.edition === story.editionId
			? volume
			: undefined;
	const lookup = !!entry && !savedVolume && story.credit === "Original";
	const [position, setPosition] = useState<Position>();
	useEffect(() => {
		if (!lookup) return;
		let active = true;
		resume(story)
			.then((value) => {
				if (active) setPosition(value);
			})
			.catch(() => {
				if (active) setPosition(undefined);
			});
		return () => {
			active = false;
		};
	}, [story, lookup]);

	if (savedVolume)
		return {
			href: "/volume/" + story.id + "/" + savedVolume.position + "?resume",
			label: "Resume book · ¶ " + (savedVolume.position + 1),
		};
	if (lookup && position)
		return {
			href: "/source/" + position.id + "/" + position.paragraph,
			label: "Resume · ¶ " + position.paragraph,
		};
	return { href: "/read/" + story.id, label: "Read again" };
}

export function uniqueBooks(stories: readonly Story[]) {
	return [...new Map(stories.map((item) => [item.bookId, item])).values()];
}
