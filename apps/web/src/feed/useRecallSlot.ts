import { isPrepared, type Story } from "@riffle/core/catalog";
import { useEffect, useState, useCallback } from "react";
import { useSession } from "../library/session";
import { due, nextReview } from "../recall/schedule";

export type RecallSlot = { id: string; recallStory: Story };

// Pin the question until the reader moves on, even when submitting removes it
// from the due queue. Passing a question defers it for this visit to Discover.
export function useRecallSlot(anchor: Story | undefined, moving: boolean) {
	const { data } = useSession();
	const [deferred, setDeferred] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const [slot, setSlot] = useState<RecallSlot>();
	const [current, setCurrent] = useState<Story>();
	const active = !!slot && !!anchor && current === anchor;
	const defer = useCallback((question: Story) => {
		setDeferred((previous) => new Set(previous).add(question.id));
		setSlot(undefined);
		setCurrent(undefined);
	}, []);
	useEffect(() => {
		if (!anchor || slot || moving) return;
		const at = nextReview(data, deferred);
		if (!Number.isFinite(at)) return;
		const controller = new AbortController();
		async function schedule() {
			const story = due(data, Date.now(), deferred);
			if (!story) return;
			if (isPrepared(story) && !story.prompt) {
				try {
					const { openEdition } = await import("./prepared");
					if (controller.signal.aborted) return;
					await openEdition(story, controller.signal);
				} catch {
					if (!controller.signal.aborted) defer(story);
					return;
				}
			}
			if (!controller.signal.aborted)
				setSlot({ id: "recall:" + story.id, recallStory: story });
		}
		const timer = window.setTimeout(
			schedule,
			Math.min(2147483647, Math.max(0, at - Date.now())),
		);
		return () => {
			controller.abort();
			window.clearTimeout(timer);
		};
	}, [data, slot, deferred, anchor, defer, moving]);
	return {
		slot,
		active,
		enter: () => setCurrent(anchor),
		leave: (forward: boolean) => {
			if (slot && forward) defer(slot.recallStory);
			else setCurrent(undefined);
		},
	};
}
