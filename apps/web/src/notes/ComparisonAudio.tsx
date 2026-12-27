import { useLayoutEffect, useRef, useState } from "react";
import { Pause, Volume2 } from "lucide-react";
import {
	narrationLanguages,
	type NarrationLocale,
} from "@riffle/core/languages";

// Build-time URLs only. A mismatched server or an unpublished translation
// keeps the text comparison without offering a broken player.
const recordings = import.meta.glob<string>("./recordings/*.mp3", {
	eager: true,
	query: "?url",
	import: "default",
});

export function ComparisonAudio({
	file,
	locale,
	pause,
}: {
	file: string;
	locale: NarrationLocale;
	pause: () => void;
}) {
	const src = recordings["./recordings/" + file];
	const ref = useRef<HTMLAudioElement>(null);
	const [state, set] = useState<"Listen" | "Resume" | "Pause" | "error">(
		"Listen",
	);
	useLayoutEffect(() => {
		const audio = ref.current;
		if (!audio) return;
		const stop = () => audio.pause();
		window.addEventListener("pagehide", stop);
		return () => {
			window.removeEventListener("pagehide", stop);
			stop();
		};
	}, []);
	if (!src || !file.startsWith(locale + "-")) return null;
	if (state === "error")
		return <small role="status">Recording unavailable.</small>;
	return (
		<button
			type="button"
			className="compare-audio"
			aria-label={state + " in " + narrationLanguages[locale]}
			onClick={() => {
				const audio = ref.current;
				if (!audio) return;
				if (!audio.paused) return audio.pause();
				pause();
				void audio.play().catch((error) => {
					if (error.name !== "AbortError") set("error");
				});
			}}
		>
			{state === "Pause" ? <Pause /> : <Volume2 />} {state}
			<audio
				ref={ref}
				src={src}
				preload="none"
				onPlay={() => set("Pause")}
				onPause={(event) =>
					set(event.currentTarget.ended ? "Listen" : "Resume")
				}
				onEnded={() => set("Listen")}
				onError={() => set("error")}
			/>
		</button>
	);
}
