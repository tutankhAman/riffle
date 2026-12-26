import {
	Headphones,
	Pause,
	Play,
	RotateCcw,
	RotateCw,
	Square,
	Timer,
	ChevronDown,
	ChevronUp,
} from "lucide-react";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import "./volumeAudio.css";

export type AudioState =
	"idle" | "loading" | "playing" | "paused" | "failed" | "ended";
type Transport = {
	state: AudioState;
	stop: () => void;
	toggle: () => void;
	skip: (seconds: number) => void;
};

function useMediaSession(
	{ state, toggle, skip, stop }: Transport,
	title: string,
	author: string,
) {
	const control = useEffectEvent((event: MediaSessionActionDetails) => {
		switch (event.action) {
			case "play":
				if (state === "paused") toggle();
				break;
			case "pause":
				if (state === "playing") toggle();
				break;
			case "stop":
				stop();
				break;
			case "seekbackward":
				skip(-15);
				break;
			case "seekforward":
				skip(15);
				break;
		}
	});
	const active =
		state === "playing" || state === "paused" || state === "loading";
	useEffect(() => {
		if (!active || !navigator.mediaSession) return;
		const session = navigator.mediaSession;
		if (typeof MediaMetadata === "function")
			session.metadata = new MediaMetadata({
				title,
				artist: author,
				album: "Riffle",
			});
		const supported: MediaSessionAction[] = [];
		for (const action of [
			"play",
			"pause",
			"stop",
			"seekbackward",
			"seekforward",
		] as const) {
			try {
				session.setActionHandler(action, (event) => control(event));
				supported.push(action);
			} catch {
				// Mobile browsers expose different transport actions.
			}
		}
		return () => {
			for (const action of supported) session.setActionHandler(action, null);
			session.metadata = null;
			session.playbackState = "none";
		};
	}, [active, title, author]);
	useEffect(() => {
		if (navigator.mediaSession && active)
			navigator.mediaSession.playbackState =
				state === "playing" ? "playing" : "paused";
	}, [state, active]);
}

function clock(time: number) {
	return (
		Math.floor(time / 60) + ":" + String(Math.floor(time % 60)).padStart(2, "0")
	);
}

export function VolumeAudio(
	props: Transport & {
		title: string;
		author: string;
		elapsed: number;
		duration: number;
		rate: number;
		speeds: number[];
		setRate: (value: number) => void;
		seek: (time: number) => void;
		begin: () => void;
		listen: () => void;
		retry: () => void;
		status: string;
		chapterTitle?: string | undefined;
	},
) {
	const {
		state,
		stop,
		toggle,
		skip,
		title,
		author,
		elapsed,
		duration,
		rate,
		speeds,
		setRate,
		seek,
		begin,
		listen,
		retry,
		status,
		chapterTitle,
	} = props;
	const [preview, setPreview] = useState<number>();
	const dragging = useRef(false);
	const [open, setOpen] = useState(false);
	const [timer, setTimer] = useState(0);
	const root = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const id = useId();
	const playing = state === "playing";
	const active = playing || state === "paused";
	const loading = state === "loading";
	const failed = state === "failed";
	useMediaSession(props, title, author);
	useEffect(() => {
		if (failed) setOpen(true);
		if (state === "idle" || state === "ended" || failed) setTimer(0);
	}, [failed, state]);
	const sleep = useEffectEvent(() => {
		setTimer(0);
		if (playing) toggle();
		else if (loading) stop();
	});
	useEffect(() => {
		if (!timer) return;
		const timeout = window.setTimeout(() => sleep(), timer * 60000);
		return () => window.clearTimeout(timeout);
	}, [timer]);
	useEffect(() => {
		if (!open) return;
		const outside = (event: Event) => {
			if (event.target instanceof Node && !root.current?.contains(event.target))
				setOpen(false);
		};
		const escape = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.stopPropagation();
				setOpen(false);
				trigger.current?.focus();
			}
		};
		document.addEventListener("pointerdown", outside);
		document.addEventListener("focusin", outside);
		document.addEventListener("keydown", escape, true);
		return () => {
			document.removeEventListener("pointerdown", outside);
			document.removeEventListener("focusin", outside);
			document.removeEventListener("keydown", escape, true);
		};
	}, [open]);
	const label = playing
		? "Playing"
		: active
			? "Paused"
			: loading
				? "Loading"
				: failed
					? "Retry"
					: "Listen";
	return (
		<div
			className="volume-audio"
			ref={root}
			role="group"
			aria-label="AI audiobook in English"
		>
			{!open && active && (
				<button
					className="audio-mini"
					type="button"
					aria-label={playing ? "Pause" : "Resume"}
					onClick={toggle}
				>
					{playing ? <Pause /> : <Play />}
				</button>
			)}
			<button
				className="audio-trigger"
				type="button"
				ref={trigger}
				aria-expanded={open}
				aria-controls={id}
				aria-label={
					active || loading
						? "Audiobook controls"
						: failed
							? "Retry audio"
							: "Listen from here"
				}
				onClick={() => {
					if (active || loading) setOpen(!open);
					else {
						setOpen(true);
						if (failed) retry();
						else listen();
					}
				}}
			>
				{active && !open ? <ChevronUp /> : <Headphones />}
				<span>{label}</span>
			</button>
			<div
				id={id}
				className="audio-popover"
				hidden={!open}
				role="region"
				aria-label="Audiobook controls"
			>
				<div className="audio-row">
					<div>
						<strong title={chapterTitle}>{chapterTitle ?? title}</strong>
						<div role="status">
							{active ? "AI narration · English" : status}
						</div>
					</div>
					<button
						aria-label="Collapse audiobook"
						type="button"
						onClick={() => {
							setOpen(false);
							trigger.current?.focus();
						}}
					>
						<ChevronDown />
					</button>
				</div>
				{(active || loading) && (
					<>
						<div className="audio-row audio-time">
							{chapterTitle !== undefined ? (
								<>
									<span title="Estimated chapter position">
										≈{clock(preview ?? elapsed)}
									</span>
									<input
										type="range"
										aria-label="Seek within chapter"
										aria-valuetext={
											"Approximately " +
											clock(preview ?? elapsed) +
											" of approximately " +
											clock(duration)
										}
										value={preview ?? elapsed}
										min={0}
										max={duration}
										step={0.1}
										disabled={loading}
										onPointerDown={(e) => {
											dragging.current = true;
											e.currentTarget.setPointerCapture(e.pointerId);
										}}
										onChange={(e) => {
											if (dragging.current) setPreview(e.target.valueAsNumber);
											else seek(e.target.valueAsNumber);
										}}
										onPointerUp={(e) => {
											if (dragging.current && preview !== undefined)
												seek(e.currentTarget.valueAsNumber);
											dragging.current = false;
											setPreview(undefined);
										}}
										onPointerCancel={() => {
											dragging.current = false;
											setPreview(undefined);
										}}
									/>
									<span title="Estimated chapter duration">
										≈{clock(duration)}
									</span>
								</>
							) : (
								<span>
									{loading ? "Preparing audio…" : "Chapter timing unavailable"}
								</span>
							)}
						</div>
						<div className="audio-row">
							<select
								aria-label="Audiobook speed"
								value={rate}
								onChange={(e) => setRate(Number(e.target.value))}
							>
								{speeds.map((value) => (
									<option key={value} value={value}>
										{value}×
									</option>
								))}
							</select>
							<button
								type="button"
								aria-label="Back 15 seconds"
								disabled={loading || !duration}
								onClick={() => skip(-15)}
							>
								<RotateCcw />
								<span>15</span>
							</button>
							<button
								className="audio-play"
								type="button"
								aria-label={
									loading ? "Cancel audio" : playing ? "Pause" : "Resume"
								}
								onClick={loading ? stop : toggle}
							>
								{loading ? <Square /> : playing ? <Pause /> : <Play />}
							</button>
							<button
								type="button"
								aria-label="Forward 15 seconds"
								disabled={loading || !duration}
								onClick={() => skip(15)}
							>
								<RotateCw />
								<span>15</span>
							</button>
							<label className="audio-sleep">
								<Timer />
								{timer ? timer + "m" : "Off"}
								<select
									aria-label="Sleep timer"
									value={timer}
									onChange={(e) => setTimer(Number(e.target.value))}
								>
									<option value="0">Sleep timer off</option>
									{[5, 10, 15, 30, 45, 60].map((n) => (
										<option key={n} value={n}>
											{n} minutes
										</option>
									))}
								</select>
							</label>
						</div>
					</>
				)}
				<div className="audio-row audio-actions">
					<button type="button" onClick={begin}>
						From beginning
					</button>
					{active || loading ? (
						<button
							type="button"
							onClick={() => {
								stop();
								setOpen(false);
								trigger.current?.focus();
							}}
						>
							<Square />
							Stop audiobook
						</button>
					) : (
						<button type="button" onClick={failed ? retry : listen}>
							<Headphones />
							{failed ? "Try again" : "Listen from here"}
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
