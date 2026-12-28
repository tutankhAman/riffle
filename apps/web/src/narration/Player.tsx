import { discoverLanguage } from "@riffle/core/languages";
import { BookPlayer } from "./BookPlayer";
import { account } from "../account/port";
import { useListen, usePlayback } from "./usePlayback";
import { Headphones, Pause } from "lucide-react";
import { useRef, useLayoutEffect, useState } from "react";
import { isPrepared, type Story } from "@riffle/core/catalog";
import { currentData, update, useSession } from "../library/session";

export function setNarration(hindi: boolean) {
	update((data) => ({
		...data,
		taste: { ...data.taste, narrateHindi: hindi },
	}));
}
export function switchText() {
	update((data) => ({
		...data,
		taste: {
			...data.taste,
			discoverLocale: data.taste.hindi ? "en" : "hi",
			hindi: !data.taste.hindi,
		},
	}));
}
type Props = { story: Story; layer: "hook" | "read" };
export function Player({ story, layer }: Props) {
	const { taste } = currentData();
	const locale = discoverLanguage(taste);
	if (isPrepared(story))
		return import.meta.env?.VITE_RIFFLE_READER_ONLY === "true" ||
			layer === "hook" ? null : (
			<BookPlayer
				story={story}
				locale={locale}
				voice={taste.readerVoice}
				key={
					story.editionId +
					":" +
					(taste.readerVoice ?? "girish") +
					":" +
					locale +
					":" +
					(account?.snapshot.epoch ?? "guest")
				}
			/>
		);
	return <SamplePlayer story={story} layer={layer} />;
}
function SamplePlayer({ story, layer }: Props) {
	const onListen = useListen(story);
	const { taste } = useSession().data;
	const language = taste.narrateHindi ? "hi" : "en";
	const src =
		story.id === "crow" && language === "en" && layer === "hook"
			? "/crow.wav"
			: "/audio/" + story.id + "-" + language + "-" + layer + ".mp3";
	return (
		<Controls
			key={src}
			onListen={onListen}
			src={src}
			language={language}
			compact={layer === "hook"}
		/>
	);
}
function Controls({
	onListen,
	src,
	language,
	compact,
}: {
	src: string;
	onListen: () => void;
	language: "hi" | "en";
	compact: boolean;
}) {
	const ref = useRef<HTMLAudioElement>(null);
	const playback = usePlayback(ref, onListen);
	const [state, setState] = useState<"paused" | "playing" | "failed">("paused");
	const [duration, setDuration] = useState(0);
	const [elapsed, setElapsed] = useState(0);
	const [speed, setSpeed] = useState(1);
	const playing = state === "playing";
	useLayoutEffect(() => {
		const audio = ref.current;
		return () => {
			audio?.pause();
		};
	}, []);
	async function toggle() {
		const audio = ref.current;
		if (!audio) return;
		if (state === "failed") audio.load();
		else if (!audio.paused) {
			playback.current?.cancel();
			audio.pause();
			return;
		}

		try {
			playback.current?.start();
			audio.playbackRate = speed;
			await audio.play();
		} catch (error) {
			if (error instanceof DOMException && error.name === "AbortError") {
				if (audio.paused) playback.current?.cancel();
				return;
			}
			if (ref.current === audio) {
				playback.current?.cancel();
				setState("failed");
			}
		}
	}
	return (
		<div className={compact ? "clip" : "narration"}>
			<audio
				ref={ref}
				src={src}
				preload="none"
				onPlaying={() => setState("playing")}
				onPause={() =>
					setState((current) => (current === "failed" ? current : "paused"))
				}
				onError={() => setState("failed")}
				onDurationChange={(event) => {
					if (Number.isFinite(event.currentTarget.duration))
						setDuration(event.currentTarget.duration);
				}}
				onTimeUpdate={(event) => setElapsed(event.currentTarget.currentTime)}
			/>
			<button className="listen" type="button" onClick={toggle}>
				{playing ? <Pause /> : <Headphones />}
				{state === "failed" ? "Retry audio" : playing ? "Pause" : "Listen"}
			</button>
			{!compact && (
				<select
					aria-label="Narration language"
					value={language}
					onChange={(event) => setNarration(event.target.value === "hi")}
				>
					<option value="en">English</option>
					<option value="hi">Hindi</option>
				</select>
			)}
			{compact && (
				<span aria-label="Narration language">{language.toUpperCase()}</span>
			)}
			{(!compact || duration > 0) && (
				<div className="timeline">
					<input
						type="range"
						aria-label="Seek narration"
						disabled={!duration}
						min={0}
						step={0.1}
						max={duration}
						value={Math.min(elapsed, duration)}
						onInput={(event) => {
							const time = event.currentTarget.valueAsNumber;
							setElapsed(time);
							if (ref.current) ref.current.currentTime = time;
						}}
					/>
					<span>{Math.floor(elapsed)}s</span>
					<select
						aria-label="Playback speed"
						value={speed}
						onChange={(event) => {
							const rate = Number(event.target.value);
							setSpeed(rate);
							if (ref.current) ref.current.playbackRate = rate;
						}}
					>
						{[0.75, 1, 1.25, 1.5, 2].map((rate) => (
							<option key={rate} value={rate}>
								{rate}×
							</option>
						))}
					</select>
				</div>
			)}
		</div>
	);
}
