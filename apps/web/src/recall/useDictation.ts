import { useEffect, useRef, useState } from "react";

// Web Speech is optional, and some browsers still use the prefixed constructor.
type Recognition = {
	lang: string;
	start(): void;
	stop(): void;
	abort(): void;
	onresult: (event: { results: SpeechRecognitionResultList }) => void;
	onerror: (event: { error: string }) => void;
	onend: () => void;
};
type SpeechWindow = Window & {
	SpeechRecognition?: new () => Recognition;
	webkitSpeechRecognition?: new () => Recognition;
};

export function useDictation(
	active: boolean,
	hindi: boolean,
	append: (text: string) => void,
) {
	const session = useRef<Recognition | null>(null);
	const [listening, setListening] = useState(false);
	const [notice, setNotice] = useState("");
	const browser = window as SpeechWindow;
	const Recognizer =
		browser.SpeechRecognition ?? browser.webkitSpeechRecognition;

	function cancel() {
		const current = session.current;
		session.current = null;
		current?.abort();
		setListening(false);
	}

	useEffect(() => {
		if (!active) return;
		function hide() {
			if (document.hidden) cancel();
		}
		document.addEventListener("visibilitychange", hide);
		return () => {
			document.removeEventListener("visibilitychange", hide);
			cancel();
		};
	}, [active]);

	function start() {
		if (!active || session.current || !Recognizer) return;
		setNotice("");
		try {
			const recognition = new Recognizer();
			session.current = recognition;
			recognition.lang = hindi ? "hi-IN" : "en-IN";
			// Single utterance, final results only. Never submit on recognition.
			let transcript = "";
			recognition.onresult = (event) => {
				transcript = event.results[0]?.[0]?.transcript.trim() ?? "";
			};
			recognition.onerror = ({ error }) => {
				if (session.current !== recognition) return;
				session.current = null;
				setListening(false);
				setNotice(
					error === "not-allowed"
						? "Microphone blocked. You can still type."
						: "Couldn’t hear that. Try again or type.",
				);
			};
			recognition.onend = () => {
				if (session.current !== recognition) return;
				session.current = null;
				setListening(false);
				if (transcript) append(transcript);
				else setNotice("No speech detected. Try again or type.");
			};
			setListening(true);
			recognition.start();
		} catch {
			cancel();
			setNotice("Couldn’t start dictation. You can still type.");
		}
	}
	return {
		available: Boolean(Recognizer),
		listening,
		notice,
		start,
		cancel,
		stop: () => session.current?.stop(),
	};
}
