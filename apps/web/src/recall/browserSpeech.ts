import { languageTag, type NarrationLocale } from "@riffle/core/languages";

// SpeechRecognition is still prefixed in some mobile browsers.
type Recognition = {
	lang: string;
	continuous: boolean;
	interimResults: boolean;
	onerror: ((event: { error: string }) => void) | null;
	onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null;
	onend: (() => void) | null;
	start(): void;
	stop(): void;
	abort(): void;
};

type Constructor = new () => Recognition;
export function browserSpeech() {
	const scope = globalThis as typeof globalThis & {
		SpeechRecognition?: Constructor;
		webkitSpeechRecognition?: Constructor;
	};
	return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

// Each result list is a fresh snapshot, including revisions to the last words.
export function spokenText(
	results: SpeechRecognitionResultList,
	finalOnly = false,
) {
	return Array.from(results)
		.filter((result) => !finalOnly || result.isFinal)
		.map((result) => result[0]?.transcript.trim())
		.filter(Boolean)
		.join(" ");
}

export function recognize(
	Recognition: Constructor,
	language: NarrationLocale,
	preview: (text: string) => void,
	accept: (text: string) => void,
	fail: (message: "silent" | "failed" | "blocked") => void,
) {
	const recognition = new Recognition();
	recognition.lang = languageTag(language) + "-IN";
	recognition.continuous = true;
	recognition.interimResults = true;
	let confirmed = "";
	let stopping = false;
	recognition.onerror = ({ error }) => {
		if (confirmed) return accept(confirmed);
		fail(
			error === "not-allowed" || error === "service-not-allowed"
				? "blocked"
				: error === "no-speech"
					? "silent"
					: "failed",
		);
	};
	recognition.onresult = ({ results }) => {
		confirmed = spokenText(results, true);
		preview(spokenText(results));
		if (
			stopping &&
			confirmed &&
			Array.from(results).every((result) => result.isFinal)
		)
			accept(confirmed);
	};
	function finish() {
		if (confirmed) accept(confirmed);
		else fail("silent");
	}
	recognition.onend = finish;
	return {
		start: () => recognition.start(),
		stop: () => {
			stopping = true;
			recognition.stop();
		},
		finish,
		cancel() {
			recognition.onresult = recognition.onerror = recognition.onend = null;
			recognition.abort();
		},
	};
}
