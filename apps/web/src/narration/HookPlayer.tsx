import type { Story } from "@riffle/core/catalog";
import { useListen, usePlayback } from "./usePlayback";
import { Headphones, Pause, Volume2, VolumeX, X } from "lucide-react";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { prepareHook, probeHook } from "./hook";
import { streamAudio } from "./stream";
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

const muteKey = "riffle:mute-hooks";
let sessionMuted: boolean | undefined;
function readMute() {
	if (sessionMuted !== undefined) return sessionMuted;
	try {
		return localStorage.getItem(muteKey) === "true";
	} catch {
		return false;
	}
}

export function HookPlayer({
	story,
	locale,
}: {
	story: Story;
	locale: Locale;
}) {
	const onListen = useListen(story);
	const [muted, setMuted] = useState(readMute);
	const Volume = muted ? VolumeX : Volume2;
	const label = muted ? "Unmute hooks" : "Mute hooks";
	function toggleMute() {
		setMuted(!muted);
		try {
			localStorage.setItem(muteKey, String(!muted));
			sessionMuted = undefined;
		} catch {
			// Keep the setting for this session when storage is blocked.
			sessionMuted = !muted;
		}
	}
	useLayoutEffect(() => {
		function sync(event: StorageEvent) {
			if (event.key === muteKey || event.key === null) setMuted(readMute());
		}
		window.addEventListener("storage", sync);
		return () => window.removeEventListener("storage", sync);
	}, []);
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
			<button
				type="button"
				className="hook-mute"
				aria-label={label}
				title={label}
				onClick={toggleMute}
			>
				<Volume aria-hidden="true" />
			</button>
			{!muted && <Recording key={url} url={url} onListen={onListen} />}
		</div>
	);
}

function Recording({ url, onListen }: { url: string; onListen: () => void }) {
	const audio = useRef<HTMLAudioElement>(null);
	const playback = usePlayback(audio, onListen);
	const pending = useRef<AbortController | null>(null);

	const [state, setState] = useState<State>("idle");
	const [duration, setDuration] = useState(0);
	const [elapsed, setElapsed] = useState(0);
	const [speed, setSpeed] = useState(1);

	const autoplay = useEffectEvent(() => {
		if (!document.hidden && state === "idle" && !pending.current)
			void toggle(true);
	});
	const interrupt = useEffectEvent(() => {
		if (state === "waiting" || state === "playing") void toggle();
	});
	useLayoutEffect(() => {
		const player = audio.current;
		if (!player) return;
		let visible = false;
		let timer: number | undefined;
		function update() {
			window.clearTimeout(timer);
			if (document.hidden || !visible) interrupt();
			else timer = window.setTimeout(autoplay, 300);
		}
		// Only the active card mounts this controller. Wait for the slide to
		// settle too, so a quick series of swipes doesn't buy unheard audio.
		const observer = new IntersectionObserver(
			([entry]) => {
				visible = !!entry && entry.intersectionRatio >= 0.65;
				update();
			},
			{ threshold: 0.65 },
		);
		observer.observe(player.closest(".slide") ?? player.parentElement!);
		document.addEventListener("visibilitychange", update);
		return () => {
			window.clearTimeout(timer);
			observer.disconnect();
			document.removeEventListener("visibilitychange", update);
			pending.current?.abort();
			player.pause();
			if (player.src) URL.revokeObjectURL(player.src);
			player.removeAttribute("src");
			player.load();
		};
	}, [url]);

	async function toggle(automatic = false) {
		const player = audio.current;
		if (!player) return;
		if (state === "waiting") {
			playback.current?.cancel();
			pending.current?.abort();
			player.pause();
			if (player.src) {
				URL.revokeObjectURL(player.src);
				player.removeAttribute("src");
				player.load();
			}
			setState("paused");
			return;
		}
		if (state === "playing" || !player.paused) {
			playback.current?.cancel();
			player.pause();
			setState("paused");
			return;
		}
		if (state === "failed" && player.src) {
			pending.current?.abort();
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
		// Automatic narration alone is not a signal of reading interest.
		if (!automatic) playback.current?.start();
		try {
			if (!player.src) {
				const cached = await probeHook(url, signal);
				signal.throwIfAborted();
				const recording = cached ?? (await prepareHook(url, signal));
				signal.throwIfAborted();
				if (recording instanceof Response)
					await streamAudio(player, recording, signal);
				else player.src = URL.createObjectURL(recording);
				signal.throwIfAborted();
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
				data-speaking={playing || undefined}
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
			<button
				type="button"
				className="listen"
				aria-label={labels[state]}
				onClick={() => void toggle()}
			>
				<Icon aria-hidden="true" />
				{state === "failed" ? "Retry" : labels[state]}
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
