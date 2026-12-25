import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import type { Story } from "@riffle/core/catalog";
import { activity } from "../library/session";
import { observePlayback } from "./listen";

// Track completion above the language-keyed player so a locale change
// cannot generate a second listen for the same visit.
export function useListen(story: Story) {
	const completed = useRef<string | null>(null);
	return useCallback(() => {
		if (completed.current === story.id) return;
		completed.current = story.id;
		activity(story, { kind: "listen" });
	}, [story]);
}

export function usePlayback(
	audio: RefObject<HTMLAudioElement | null>,
	complete: () => void,
) {
	const playback = useRef<ReturnType<typeof observePlayback> | null>(null);
	useLayoutEffect(() => {
		if (!audio.current) return;
		const observer = observePlayback(audio.current, document, complete);
		playback.current = observer;
		return () => {
			observer.dispose();
			playback.current = null;
		};
	}, [audio, complete]);
	return playback;
}
