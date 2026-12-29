import type { NarrationLocale } from "@riffle/core/languages";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { previewSpeech } from "../pico/captions";
import { browserSpeech, recognize } from "./browserSpeech";
import { dictationCopy } from "./dictationCopy";

type Session = {
	controller: AbortController;
	recorder?: MediaRecorder;
	captions?: AbortController;
	speech?: ReturnType<typeof recognize>;
	timer?: number;
};

function release(session: Session) {
	window.clearTimeout(session.timer);
	session.speech?.cancel();
	session.captions?.abort();
	const recorder = session.recorder;
	if (!recorder) return;
	recorder.onstop = null;
	recorder.onerror = null;
	recorder.ondataavailable = null;
	if (recorder.state !== "inactive") recorder.stop();
	for (const track of recorder.stream.getTracks()) track.stop();
	delete session.recorder;
}

export function withDictation(draft: string, words: string) {
	return words ? [draft.trimEnd(), words].filter(Boolean).join(" ") : draft;
}

export function useDictation(
	active: boolean,
	append: (text: string) => void,
	options?:
		| { owner: string; book?: string | undefined }
		| { browser: NarrationLocale }
		| { sarvam: NarrationLocale },
	locale?: NarrationLocale,
) {
	const note = options && "owner" in options ? options : undefined;
	const browser = options && "browser" in options ? options.browser : undefined;
	const sarvam = options && "sarvam" in options ? options.sarvam : undefined;
	const Recognition = browser && browserSpeech();
	const current = useRef<Session | null>(null);
	const [phase, setPhase] = useState<
		"idle" | "requesting" | "recording" | "transcribing"
	>("idle");
	const [preview, show] = useState("");
	const field = useRef<HTMLTextAreaElement>(null);
	useLayoutEffect(() => {
		const el = field.current;
		if (el && preview) el.scrollTop = el.scrollHeight;
	}, [preview]);
	const copy = dictationCopy[locale ?? browser ?? sarvam ?? "en"];
	const [notice, setNotice] = useState<keyof typeof copy>();
	const mimeType =
		!browser &&
		typeof MediaRecorder !== "undefined" &&
		typeof MediaRecorder.isTypeSupported === "function" &&
		typeof navigator.mediaDevices?.getUserMedia === "function"
			? [
					"audio/webm;codecs=opus",
					"audio/mp4",
					"audio/ogg;codecs=opus",
					"audio/webm",
				].find((type) => MediaRecorder.isTypeSupported(type))
			: undefined;

	const cancel = useCallback(() => {
		const session = current.current;
		if (!session) return;
		current.current = null;
		session.controller.abort();
		release(session);
		show("");
		setPhase("idle");
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: Changing language, microphone provider, or notebook must cancel the previous recording.
	useEffect(() => {
		if (!active) return;
		function hide() {
			if (document.hidden) cancel();
		}
		document.addEventListener("visibilitychange", hide);
		window.addEventListener("pagehide", cancel);
		return () => {
			document.removeEventListener("visibilitychange", hide);
			window.removeEventListener("pagehide", cancel);
			cancel();
		};
	}, [active, cancel, browser, sarvam, note?.owner, note?.book]);

	function stop() {
		const session = current.current;
		if (session?.speech) {
			window.clearTimeout(session.timer);
			setPhase("transcribing");
			session.timer = window.setTimeout(() => {
				if (current.current !== session) return;
				session.speech?.finish();
			}, 5000);
			session.speech.stop();
			return;
		}
		const recorder = session?.recorder;
		if (recorder?.state === "recording") recorder.stop();
	}

	async function start() {
		if (!active || current.current) return;
		if (!mimeType && !Recognition) {
			setNotice("keyboard");
			return;
		}
		const session: Session = { controller: new AbortController() };
		current.current = session;
		setPhase("requesting");
		setNotice(undefined);
		function fail(message: keyof typeof copy) {
			if (current.current !== session) return;
			cancel();
			setNotice(message);
		}
		function update(text: string) {
			if (current.current === session) show(text);
		}
		let stream: MediaStream | undefined;
		try {
			if (browser && Recognition) {
				session.speech = recognize(
					Recognition,
					browser,
					update,
					(text) => {
						if (current.current !== session) return;
						append(text);
						cancel();
					},
					fail,
				);
				setPhase("recording");
				session.timer = window.setTimeout(stop, 28000);
				session.speech.start();
				return;
			}
			if (!mimeType) return fail("failed");
			stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			if (current.current !== session) {
				for (const track of stream.getTracks()) track.stop();
				return;
			}
			const recorder = new MediaRecorder(stream, {
				mimeType,
				audioBitsPerSecond: 64000,
			});
			session.recorder = recorder;
			const chunks: Blob[] = [];
			recorder.ondataavailable = (event) => chunks.push(event.data);
			recorder.onerror = () => fail("failed");
			recorder.onstop = async () => {
				if (current.current !== session) return;
				release(session);
				const body = new Blob(chunks, { type: mimeType });
				if (!body.size) return fail("silent");
				setPhase("transcribing");
				try {
					const response = await fetch(
						note ? "/v1/notes/dictate" : "/v1/recall/transcribe",
						{
							headers: note
								? {
										"x-reader": note.owner,
										...(note.book ? { "x-book": note.book } : {}),
									}
								: {},
							method: "POST",
							body,
							redirect: "error",
							signal: AbortSignal.any([
								session.controller.signal,
								AbortSignal.timeout(20000),
							]),
						},
					);
					if (response.status === 401) return fail("login");
					if (!response.ok) throw Error();
					const { transcript } = await response.json();
					if (current.current !== session) return;
					if (typeof transcript !== "string" || !transcript.trim())
						return fail("silent");
					append(transcript.trim());
					cancel();
				} catch {
					fail("transcriptionError");
				}
			};
			recorder.start();
			const track = stream.getAudioTracks()[0];
			if (sarvam && track) {
				session.captions = new AbortController();
				void previewSpeech(
					track,
					sarvam,
					session.captions.signal,
					update,
					"dictation",
				);
			}
			setPhase("recording");
			// Leave headroom for encoder padding under Sarvam's 30-second limit.
			session.timer = window.setTimeout(stop, 28000);
		} catch (error) {
			if (!session.recorder)
				for (const track of stream?.getTracks() ?? []) track.stop();
			fail(
				error instanceof DOMException && error.name === "NotAllowedError"
					? "blocked"
					: "failed",
			);
		}
	}
	const available = Boolean(mimeType || Recognition);
	const disclosure = !available
		? copy.keyboardHint
		: browser
			? copy.browser
			: copy.sarvam;
	const processing = browser ? copy.finishing : copy.transcribing;
	return {
		field,
		preview,
		available,
		disclosure,
		processing,
		phase,
		notice: notice ? copy[notice] : "",
		start,
		stop,
		cancel,
	};
}
