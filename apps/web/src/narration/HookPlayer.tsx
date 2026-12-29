import type { Story } from "@riffle/core/catalog";
import { useListen, usePlayback } from "./usePlayback";
import { createPortal } from "react-dom";
import {
	Ellipsis,
	Headphones,
	Pause,
	Play,
	RotateCcw,
	Volume2,
	VolumeX,
	X,
} from "lucide-react";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { conserve } from "../feed/buffer";
import { prepareHook, nextRecording } from "./hook";
import { streamAudio } from "./stream";
import { CardLanguageMenu } from "../feed/CardLanguage";
import type { NarrationLocale } from "@riffle/core/languages";

type State = "blocked" | "idle" | "waiting" | "playing" | "paused" | "failed";
const labels = {
	blocked: "Listen",
	idle: "Listen",
	waiting: "Cancel",
	playing: "Pause",
	paused: "Listen",
	failed: "Retry audio",
};

const ahead = nextRecording();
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

const speeds = [0.75, 1, 1.25, 1.5, 2];
const speedKey = "riffle:card-speed";
let sessionSpeed: number | undefined;
function readSpeed() {
	if (sessionSpeed !== undefined) return sessionSpeed;
	try {
		const value = Number(localStorage.getItem(speedKey));
		return speeds.includes(value) ? value : 1;
	} catch {
		return 1;
	}
}

export function HookPlayer({
	story,
	nextId,
	waiting,
	locale,
	speaker,
}: {
	story: Story;
	nextId?: string | undefined;
	locale: NarrationLocale;
	waiting: boolean;
	speaker: HTMLDivElement;
}) {
	const onListen = useListen(story);
	const [muted, setMuted] = useState(readMute);
	const [speed, setSpeed] = useState(readSpeed);
	const [open, setOpen] = useState(false);
	const menu = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	useLayoutEffect(() => {
		if (!open) return;
		function outside(e: Event) {
			if (e.target instanceof Node && !menu.current?.contains(e.target))
				setOpen(false);
		}
		function escape(e: KeyboardEvent) {
			if (e.key !== "Escape") return;
			e.preventDefault();
			setOpen(false);
			trigger.current?.focus();
		}
		document.addEventListener("pointerdown", outside);
		document.addEventListener("focusin", outside);
		document.addEventListener("keydown", escape);
		return () => {
			document.removeEventListener("pointerdown", outside);
			document.removeEventListener("focusin", outside);
			document.removeEventListener("keydown", escape);
		};
	}, [open]);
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
	useLayoutEffect(() => {
		if (muted) ahead.clear();
		const clearHidden = () => {
			if (document.hidden) ahead.clear();
		};
		document.addEventListener("visibilitychange", clearHidden);
		return () => document.removeEventListener("visibilitychange", clearHidden);
	}, [muted]);
	const url = "/v1/audio/" + encodeURIComponent(story.id) + "/" + locale;
	return (
		<div className="hook-player" ref={menu}>
			{createPortal(
				<button
					type="button"
					className="hook-mute"
					aria-label={label}
					title={label}
					onClick={toggleMute}
				>
					<Volume aria-hidden="true" />
				</button>,
				speaker,
			)}
			<button
				ref={trigger}
				type="button"
				className="card-options"
				aria-label="Card settings"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
			>
				<Ellipsis aria-hidden="true" />
			</button>
			<div
				className="card-menu"
				role="group"
				aria-label="Card playback"
				hidden={!open}
			>
				{open && <CardLanguageMenu locale={locale} />}
				<label>
					Speed
					<select
						aria-label="Playback speed"
						value={speed}
						onChange={(event) => {
							const value = Number(event.target.value);
							setSpeed(value);
							sessionSpeed = value;
							try {
								localStorage.setItem(speedKey, String(value));
							} catch {
								/* Session fallback above. */
							}
						}}
					>
						{speeds.map((value) => (
							<option key={value} value={value}>
								{value}×
							</option>
						))}
					</select>
				</label>
				{!muted && !waiting && (
					<Recording
						key={url}
						url={url}
						next={
							nextId && (locale === "en" || locale === "hi")
								? "/v1/audio/" + encodeURIComponent(nextId) + "/" + locale
								: undefined
						}
						speed={speed}
						speaker={speaker}
						onListen={onListen}
					/>
				)}
			</div>
		</div>
	);
}

function Recording({
	url,
	next,
	onListen,
	speed,
	speaker,
}: {
	url: string;
	next: string | undefined;
	onListen: () => void;
	speed: number;
	speaker: HTMLDivElement;
}) {
	const audio = useRef<HTMLAudioElement>(null);
	const playback = usePlayback(audio, onListen);
	const pending = useRef<AbortController | null>(null);

	const [state, setState] = useState<State>("idle");
	const [duration, setDuration] = useState(0);
	const [elapsed, setElapsed] = useState(0);
	const rate = useRef(speed);
	useLayoutEffect(() => {
		rate.current = speed;
		if (audio.current) audio.current.playbackRate = speed;
	}, [speed]);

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

	const retryAutoplay = useEffectEvent((event: Event) => {
		if (!event.isTrusted || event.defaultPrevented || document.hidden) return;
		if (!navigator.userActivation?.isActive) return;
		// A playback control already handles its own gesture.
		if (
			event.target instanceof Element &&
			event.target.closest(".speaker-slot, .hook-player")
		)
			return;
		void toggle(true);
	});
	useLayoutEffect(() => {
		if (state !== "blocked") return;
		const retry = (event: Event) => retryAutoplay(event);
		window.addEventListener("click", retry);
		window.addEventListener("keydown", retry);
		return () => {
			window.removeEventListener("click", retry);
			window.removeEventListener("keydown", retry);
		};
	}, [state]);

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
				const cached = await ahead.take(url, signal);
				signal.throwIfAborted();
				const recording = cached ?? (await prepareHook(url, signal));
				signal.throwIfAborted();
				if (recording instanceof Response)
					await streamAudio(player, recording, signal);
				else player.src = URL.createObjectURL(recording);
				signal.throwIfAborted();
			}
			player.playbackRate = rate.current;
			await player.play();
		} catch (error) {
			if (signal.aborted) return;
			playback.current?.cancel();
			setState(
				error instanceof DOMException && error.name === "NotAllowedError"
					? "blocked"
					: "failed",
			);
		}
	}
	const playing = state === "playing";
	useLayoutEffect(() => {
		if (!playing || !next || conserve()) return;
		const timer = window.setTimeout(() => {
			if (!document.hidden && audio.current && !audio.current.paused)
				ahead.warm(next);
		}, 1800);
		return () => window.clearTimeout(timer);
	}, [playing, next]);
	const Icon = playing ? Pause : state === "waiting" ? X : Headphones;
	return (
		<>
			{(state === "failed" || state === "blocked") &&
				createPortal(
					<button
						type="button"
						className="audio-recover"
						title={state === "failed" ? "Retry audio" : "Play audio"}
						onClick={() => void toggle()}
					>
						{state === "failed" ? (
							<RotateCcw aria-hidden="true" />
						) : (
							<Play aria-hidden="true" />
						)}
						<span>{state === "failed" ? "Retry audio" : "Play audio"}</span>
					</button>,
					speaker,
				)}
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
				<span className={duration > 0 ? "sr-only" : undefined}>
					{state === "failed" ? "Retry" : labels[state]}
				</span>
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
				</div>
			)}
		</>
	);
}
