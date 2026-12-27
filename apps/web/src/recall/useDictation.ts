import { useEffect, useRef, useState } from "react";

type Session = {
	controller: AbortController;
	recorder?: MediaRecorder;
	timer?: number;
};

function release(session: Session) {
	window.clearTimeout(session.timer);
	const recorder = session.recorder;
	if (!recorder) return;
	recorder.onstop = null;
	recorder.onerror = null;
	recorder.ondataavailable = null;
	if (recorder.state !== "inactive") recorder.stop();
	for (const track of recorder.stream.getTracks()) track.stop();
	delete session.recorder;
}

export function useDictation(
	active: boolean,
	append: (text: string) => void,
	note?: { owner: string; book?: string | undefined },
) {
	const current = useRef<Session | null>(null);
	const [phase, setPhase] = useState<
		"idle" | "requesting" | "recording" | "transcribing"
	>("idle");
	const [notice, setNotice] = useState("");
	const mimeType =
		typeof MediaRecorder !== "undefined" &&
		typeof navigator.mediaDevices?.getUserMedia === "function"
			? [
					"audio/webm;codecs=opus",
					"audio/mp4",
					"audio/ogg;codecs=opus",
					"audio/webm",
				].find((type) => MediaRecorder.isTypeSupported(type))
			: undefined;

	function cancel() {
		const session = current.current;
		if (!session) return;
		current.current = null;
		session.controller.abort();
		release(session);
		setPhase("idle");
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

	function stop() {
		const recorder = current.current?.recorder;
		if (recorder?.state === "recording") recorder.stop();
	}

	async function start() {
		if (!active || current.current || !mimeType) return;
		const session: Session = { controller: new AbortController() };
		current.current = session;
		setPhase("requesting");
		setNotice("");
		function fail(message: string) {
			if (current.current !== session) return;
			cancel();
			setNotice(message);
		}
		let stream: MediaStream | undefined;
		try {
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
			recorder.onerror = () => fail("Recording failed. Try again or type.");
			recorder.onstop = async () => {
				if (current.current !== session) return;
				release(session);
				const body = new Blob(chunks, { type: mimeType });
				if (!body.size) return fail("No audio recorded. Try again or type.");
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
					if (response.status === 401) return fail("Sign in again to dictate.");
					if (!response.ok) throw Error();
					const { transcript } = await response.json();
					if (current.current !== session) return;
					if (typeof transcript !== "string" || !transcript.trim())
						return fail("No speech detected. Try again or type.");
					append(transcript.trim());
					cancel();
				} catch {
					fail("Couldn’t transcribe. Try again or type.");
				}
			};
			recorder.start();
			setPhase("recording");
			// Leave headroom for encoder padding under Sarvam's 30-second limit.
			session.timer = window.setTimeout(stop, 28000);
		} catch (error) {
			if (!session.recorder)
				for (const track of stream?.getTracks() ?? []) track.stop();
			fail(
				error instanceof DOMException && error.name === "NotAllowedError"
					? "Microphone blocked. You can still type."
					: "Couldn’t start dictation. You can still type.",
			);
		}
	}
	return { available: Boolean(mimeType), phase, notice, start, stop, cancel };
}
