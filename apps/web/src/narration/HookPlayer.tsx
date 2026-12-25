import type { Story } from "@riffle/core/catalog";
import { useListen, usePlayback } from "./usePlayback";
import { Headphones, Pause, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { prepareHook, probeHook } from "./hook";
import { setNarration } from "./Player";

type Locale = "en" | "hi";
type State = "idle" | "waiting" | "playing" | "paused" | "failed";
const labels = {
	idle: "Listen",
	waiting: "Cancel",
	playing: "Pause",
	paused: "Listen",
	failed: "Retry audio",
};

export function HookPlayer({
	story,
	locale,
}: {
	story: Story;
	locale: Locale;
}) {
	const onListen = useListen(story);
	const url = "/v1/audio/" + encodeURIComponent(story.id) + "/" + locale;
	return (
		<div className="hook-player" role="group" aria-label="Hook narration">
			<select
				aria-label="Narration language"
				value={locale}
				onChange={(event) => setNarration(event.target.value === "hi")}
			>
				<option value="en">English</option>
				<option value="hi">Hindi</option>
			</select>
			<Recording key={url} url={url} onListen={onListen} />
		</div>
	);
}

function Recording({ url, onListen }: { url: string; onListen: () => void }) {
	const audio = useRef<HTMLAudioElement>(null);
	const playback = usePlayback(audio, onListen);
	const pending = useRef<AbortController | null>(null);
	const preview = useRef<Promise<Blob | null | undefined> | null>(null);
	const [state, setState] = useState<State>("idle");
	const [duration, setDuration] = useState(0);
	const [elapsed, setElapsed] = useState(0);
	const [speed, setSpeed] = useState(1);

	useLayoutEffect(() => {
		const player = audio.current;
		const controller = new AbortController();
		pending.current = controller;
		// An unsuccessful background check never queues a job or starts playback.
		preview.current = probeHook(url, controller.signal).catch(() => undefined);
		return () => {
			pending.current?.abort();
			if (player) {
				player.pause();
				if (player.src) URL.revokeObjectURL(player.src);
				player.removeAttribute("src");
				player.load();
			}
		};
	}, [url]);

	async function toggle() {
		const player = audio.current;
		if (!player) return;
		if (state === "waiting") {
			playback.current?.cancel();
			pending.current?.abort();
			preview.current = null;
			player.pause();
			setState("idle");
			return;
		}
		if (!player.paused) {
			playback.current?.cancel();
			player.pause();
			return;
		}
		if (state === "failed" && player.src) {
			URL.revokeObjectURL(player.src);
			player.removeAttribute("src");
			setDuration(0);
			setElapsed(0);
		}
		const controller =
			!pending.current || pending.current.signal.aborted
				? new AbortController()
				: pending.current;
		pending.current = controller;
		const { signal } = controller;
		setState("waiting");
		playback.current?.start();
		try {
			if (!player.src) {
				const cached = preview.current ? await preview.current : undefined;
				signal.throwIfAborted();
				preview.current = null;
				const clip =
					cached === undefined ? await probeHook(url, signal) : cached;
				const recording = clip ?? (await prepareHook(url, signal));
				signal.throwIfAborted();
				player.src = URL.createObjectURL(recording);
			}
			player.playbackRate = speed;
			await player.play();
		} catch (error) {
			if (signal.aborted) return;
			playback.current?.cancel();
			setState(
				error instanceof DOMException && error.name === "NotAllowedError"
					? "paused"
					: "failed",
			);
		}
	}
	const playing = state === "playing";
	const Icon = playing ? Pause : state === "waiting" ? X : Headphones;
	return (
		<>
			<audio
				ref={audio}
				preload="none"
				onPlaying={() => setState("playing")}
				onPause={() =>
					setState((value) => (value === "playing" ? "paused" : value))
				}
				onEnded={() => setState("paused")}
				onError={() => setState("failed")}
				onDurationChange={(event) => {
					if (Number.isFinite(event.currentTarget.duration))
						setDuration(event.currentTarget.duration);
				}}
				onTimeUpdate={(event) => setElapsed(event.currentTarget.currentTime)}
			/>
			<button type="button" className="listen" onClick={toggle}>
				<Icon aria-hidden="true" />
				{labels[state]}
			</button>
			<span role="status">
				{state === "waiting"
					? "Preparing audio…"
					: state === "failed"
						? "Audio unavailable"
						: ""}
			</span>
			{duration > 0 && state !== "failed" && (
				<div className="timeline">
					<input
						type="range"
						aria-label="Seek narration"
						min={0}
						max={duration}
						step={0.1}
						value={Math.min(duration, elapsed)}
						aria-valuetext={
							Math.floor(elapsed) + " of " + Math.ceil(duration) + " seconds"
						}
						onChange={(event) => {
							const time = event.currentTarget.valueAsNumber;
							if (audio.current) audio.current.currentTime = time;
							setElapsed(time);
						}}
					/>
					<span>{Math.floor(elapsed)}s</span>
					<select
						aria-label="Playback speed"
						value={speed}
						onChange={(event) => {
							const value = Number(event.target.value);
							if (audio.current) audio.current.playbackRate = value;
							setSpeed(value);
						}}
					>
						{[0.75, 1, 1.25, 1.5, 2].map((value) => (
							<option key={value} value={value}>
								{value}×
							</option>
						))}
					</select>
				</div>
			)}
		</>
	);
}
