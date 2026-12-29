import { Check, ChevronLeft, LoaderCircle, Play, Square } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import {
	narrationLanguages,
	readerVoiceIds,
	readerVoices,
	type NarrationLocale,
	type ReaderVoice,
} from "@riffle/core/languages";
import { localWrites, update } from "../library/session";
export type NarratorSettings = {
	locale: NarrationLocale;
	value: ReaderVoice;
	pause: () => void;
};

const palettes: Record<ReaderVoice, string[]> = {
	girish: ["#e9d3a2", "#bb9260", "#7d5c3f", "#45372e"],
	neha: ["#ffcfb5", "#e99582", "#ae5757", "#743a49"],
	shubh: ["#cfd8ba", "#89aa93", "#507e71", "#265451"],
	chandrika: ["#f5d791", "#dc904b", "#b65d3a", "#883a31"],
	varun: ["#adb9db", "#7781a8", "#484f74", "#292e50"],
	simran: ["#f6d2bc", "#c399a6", "#886887", "#593d62"],
};
// Generate the six static landscapes once, outside the playback render loop.
const landscapes = readerVoiceIds.map((voice, i) => {
	const [sky, ...hills] = palettes[voice];
	return (
		<svg
			key={voice}
			className="voice-art"
			aria-hidden
			viewBox="0 0 100 100"
			preserveAspectRatio="none"
		>
			<rect width="100" height="100" fill={sky} />
			<circle cx={i % 2 ? 28 : 72} cy={27 + i * 2} r="13" fill="#fff5d5" />
			{hills.map((fill, index) => {
				const j = index + 1;
				const points = Array.from({ length: 51 }, (_, n) => {
					const x = n * 2;
					const y =
						33 +
						15 * j +
						12 * Math.sin(x * 0.043 + i * 2 + j * 1.8) +
						5 * Math.cos(x * 0.09 + j + i * 0.9) +
						1.5 * Math.sin(x * 0.44 + i * j);
					return x + "," + Math.round(y);
				});
				return (
					<polygon
						key={fill}
						fill={fill}
						points={"0,100 " + points.join(" ") + " 100,100"}
					/>
				);
			})}
			<rect width="100" height="100" fill="#22160e40" />
		</svg>
	);
});
export function VoiceMenu({
	locale,
	value,
	pause,
	back,
}: NarratorSettings & { back: () => void }) {
	const group = useId();
	const backButton = useRef<HTMLButtonElement>(null);
	const audio = useRef<HTMLAudioElement | null>(null);
	const [choice, select] = useState(value);
	const [preview, setPreview] = useState<ReaderVoice>();
	const [loading, setLoading] = useState(false);
	const [storageError, setStorageError] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState(false);
	useLayoutEffect(() => {
		backButton.current?.focus({ preventScroll: true });
		return () => {
			audio.current?.pause();
			audio.current = null;
		};
	}, []);
	function listen(voice: ReaderVoice) {
		audio.current?.pause();
		audio.current = null;
		setError(false);
		if (preview === voice) {
			setPreview(undefined);
			return;
		}
		pause();
		const player = new Audio("/v1/voice-demos/" + locale + "/" + voice);
		audio.current = player;
		setPreview(voice);
		setLoading(true);
		function finish(failed: boolean) {
			if (audio.current !== player) return;
			audio.current = null;
			setPreview(undefined);
			setError(failed);
		}
		player.onended = () => finish(false);
		player.onerror = () => finish(true);
		void player.play().then(
			() => {
				if (audio.current === player) setLoading(false);
			},
			() => finish(true),
		);
	}

	async function confirm() {
		if (choice !== value) {
			audio.current?.pause();
			pause();
			setSaving(true);
			update((data) => ({
				...data,
				taste: { ...data.taste, readerVoice: choice },
			}));
			if (!(await localWrites())) {
				setSaving(false);
				setStorageError(true);
				return;
			}
			if (!backButton.current) return;
		}
		back();
	}
	return (
		<div className="voice-sheet">
			<header>
				<button type="button" ref={backButton} onClick={back}>
					<ChevronLeft size={17} aria-hidden />
					Reading preferences
				</button>
				<span>{narrationLanguages[locale]}</span>
			</header>
			<div className="voice-scroll">
				<h2>Choose a narrator</h2>
				<div role="radiogroup" aria-label="Narrator">
					{readerVoiceIds.map((voice, i) => {
						const { name, tone } = readerVoices[voice];
						const active = voice === preview;
						const Icon = active ? (loading ? LoaderCircle : Square) : Play;
						return (
							<div key={voice} className="voice-row">
								<button
									type="button"
									className="voice-preview"
									aria-label={(active ? "Stop preview of " : "Preview ") + name}
									onClick={() => listen(voice)}
								>
									{landscapes[i]}
									<Icon
										size={18}
										fill={active && loading ? "none" : "currentColor"}
										aria-hidden
									/>
								</button>
								<label>
									<input
										type="radio"
										name={group}
										value={voice}
										checked={choice === voice}
										onChange={() => select(voice)}
									/>
									<span>
										{name}
										<small>{tone}</small>
									</span>
									<span className="voice-radio">
										{choice === voice && (
											<Check size={13} strokeWidth={3} aria-hidden />
										)}
									</span>
								</label>
							</div>
						);
					})}
				</div>
			</div>
			<footer>
				{storageError && (
					<small role="alert">
						Voice changed in this tab. Device storage unavailable.
					</small>
				)}
				{error && <small role="status">Preview unavailable. Try again.</small>}
				<button
					className="voice-confirm"
					type="button"
					onClick={confirm}
					disabled={saving}
				>
					{saving
						? "Saving…"
						: choice === value
							? "Done"
							: "Use " + readerVoices[choice].name}
				</button>
			</footer>
		</div>
	);
}
