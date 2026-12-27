import { spokenText } from "../recall/browserSpeech";
import { languageTag, type NarrationLocale } from "@riffle/core/languages";

// Use only installed, offline speech packs. Never ask the browser's cloud
// recognizer to process a reader's audio or open a second microphone.
type Recognition = {
	lang: string;
	processLocally: boolean;
	interimResults: boolean;
	continuous: boolean;
	onresult:
		| ((event: {
				resultIndex: number;
				results: SpeechRecognitionResultList;
		  }) => void)
		| null;
	start(track: MediaStreamTrack): void;
	abort(): void;
};
type Recognizer = {
	new (): Recognition;
	available(options: {
		langs: string[];
		processLocally: true;
	}): Promise<string>;
};

export async function previewSpeech(
	track: MediaStreamTrack,
	language: NarrationLocale,
	signal: AbortSignal,
	show: (text: string, index: number) => void,
	mode: "turn" | "dictation" = "turn",
) {
	const api = window as Window & {
		SpeechRecognition?: Recognizer;
		webkitSpeechRecognition?: Recognizer;
	};
	const Engine = api.SpeechRecognition ?? api.webkitSpeechRecognition;
	// Headless Chromium exposes the method but crashes its renderer on the pack lookup.
	if (!Engine?.available || navigator.userAgent.includes("HeadlessChrome/"))
		return;
	try {
		const lang = languageTag(language) + "-IN";
		if (
			(await Engine.available({ langs: [lang], processLocally: true })) !==
				"available" ||
			signal.aborted
		)
			return;
		const recognizer = new Engine();
		if (!("processLocally" in recognizer)) return;
		recognizer.lang = lang;
		recognizer.processLocally = true;
		recognizer.continuous = true;
		recognizer.interimResults = true;
		recognizer.onresult = ({ results, resultIndex }) => {
			if (signal.aborted) return;
			if (mode === "dictation") {
				show(spokenText(results).slice(0, 4000), resultIndex);
				return;
			}
			// The agent's own transcript is authoritative, including punctuation.
			const parts: string[] = [];
			for (let i = resultIndex; i < results.length; i++) {
				const result = results[i];
				if (result && !result.isFinal && result[0])
					parts.push(result[0].transcript);
			}
			show(parts.join(" ").trim().slice(0, 4000), results.length - 1);
		};
		recognizer.start(track);
		signal.addEventListener(
			"abort",
			() => {
				recognizer.onresult = null;
				recognizer.abort();
			},
			{ once: true },
		);
	} catch {
		// An unsupported track or a disabled local pack leaves provider captions active.
	}
}
