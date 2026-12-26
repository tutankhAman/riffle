import {
	createContext,
	memo,
	useContext,
	useLayoutEffect,
	useEffectEvent,
	useRef,
	useMemo,
	useState,
} from "react";
import { wordIndex, wordTiming } from "./wordTiming";
import type { Passage } from "./Spoken";

export const WordFollow = createContext<
	((block: number, offset: number) => void) | undefined
>(undefined);

// Only the active phrase subscribes to the media clock. Schedule the next
// boundary, then re-read currentTime so stalls, rate changes and seeks don't drift.
export const SpokenWords = memo(function SpokenWords({
	passage,
	trim = 0,
}: {
	passage: Passage;
	trim?: number;
}) {
	const { text, player, offset, block } = passage;
	const words = useMemo(() => wordTiming(text), [text]);
	const follow = useContext(WordFollow);
	const [index, setIndex] = useState(() =>
		wordIndex(words, player.currentTime, player.duration),
	);
	useLayoutEffect(() => {
		if (!words.length) return;
		let timer: number | undefined;
		const controller = new AbortController();
		function sync() {
			window.clearTimeout(timer);
			if (player.ended) return;
			const duration =
				Number.isFinite(player.duration) && player.duration > 0
					? player.duration
					: words.length / 2.5;
			const now = player.currentTime;
			const i = wordIndex(words, now, duration);
			setIndex(i);
			// Background playback follows native media events without additional timers.
			if (
				document.hidden ||
				player.paused ||
				player.seeking ||
				i === words.length - 1
			)
				return;
			const delay =
				((words[i]!.until * duration - now) * 1000) / player.playbackRate;
			timer = window.setTimeout(sync, Math.max(20, delay + 2));
		}
		const options = { signal: controller.signal };
		for (const event of [
			"playing",
			"pause",
			"seeked",
			"ratechange",
			"durationchange",
			"timeupdate",
		])
			player.addEventListener(event, sync, options);
		document.addEventListener("visibilitychange", sync, options);
		sync();
		return () => {
			controller.abort();
			window.clearTimeout(timer);
		};
	}, [words, player]);
	const word = words[index];
	const mark = useRef<HTMLElement>(null);
	const revealWord = useEffectEvent(() => {
		if (word && word.start >= trim) follow?.(block, offset + word.start);
	});
	const visible = !!word && word.start >= trim;
	useLayoutEffect(() => {
		if (!follow || !visible || !mark.current) return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry && entry.intersectionRatio < 0.98) revealWord();
			},
			{ root: mark.current.closest(".volume-text"), threshold: 0.98 },
		);
		observer.observe(mark.current);
		return () => observer.disconnect();
	}, [follow, visible]);
	if (!word || word.start < trim) return text.slice(trim);
	return (
		<>
			{text.slice(trim, word.start)}
			<mark ref={mark} className="spoken" aria-current="true">
				{text.slice(word.start, word.end)}
			</mark>
			{text.slice(word.end)}
		</>
	);
});
