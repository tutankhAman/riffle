import { useEffect, useRef, useState } from "react";
import { Headphones, Pause, Play } from "lucide-react";
import manifest from "./previews/preview.json";
import { currentData } from "../library/session";
import { discoverLanguage } from "@riffle/core/languages";
import "./preview.css";

const assets = import.meta.glob<string>("./previews/*.mp3", {
	eager: true,
	query: "?url",
	import: "default",
});
const tracks = manifest.tracks.flatMap((track) => {
	const src =
		assets["./previews/" + manifest.edition + "-" + track.locale + ".mp3"];
	return src ? [{ ...track, src }] : [];
});

export function Preview({ edition }: { edition: string }) {
	const [locale, choose] = useState(() =>
		discoverLanguage(currentData().taste) === "hi" ? "hi" : "en",
	);
	const [playing, setPlaying] = useState(false);
	const [failed, fail] = useState(false);
	const player = useRef<HTMLAudioElement>(null);
	const track = tracks.find((t) => t.locale === locale) ?? tracks[0];
	useEffect(() => {
		const audio = player.current;
		const stop = () => audio?.pause();
		window.addEventListener("pagehide", stop);
		return () => {
			window.removeEventListener("pagehide", stop);
			stop();
		};
	}, [track]);
	if (!track || failed || edition !== manifest.edition) return null;
	return (
		<div className="book-preview">
			<audio
				key={track.locale}
				ref={player}
				src={track.src}
				preload="none"
				onError={() => fail(true)}
				onPlay={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onEnded={() => setPlaying(false)}
			/>
			<button
				type="button"
				onClick={() => {
					const audio = player.current;
					if (!audio) return;
					if (audio.paused)
						void audio.play().catch((e) => {
							if (e.name !== "AbortError") fail(true);
						});
					else audio.pause();
				}}
			>
				{playing ? <Pause /> : <Play />}
				{playing ? "Pause preview" : "Preview"} · {track.duration}s
			</button>
			{tracks.length > 1 && (
				<label>
					<Headphones aria-hidden="true" />
					<select
						aria-label="Preview language"
						value={track.locale}
						onChange={(e) => {
							player.current?.pause();
							setPlaying(false);
							choose(e.currentTarget.value);
						}}
					>
						{tracks.map((t) => (
							<option key={t.locale} value={t.locale}>
								{t.locale === "hi" ? "हिन्दी" : "English"}
							</option>
						))}
					</select>
				</label>
			)}
			<details>
				<summary>Transcript</summary>
				<p lang={track.locale}>{track.transcript}</p>
			</details>
		</div>
	);
}
