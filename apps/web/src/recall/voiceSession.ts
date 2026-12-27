import { followUp, type ConversationLanguage } from "@riffle/core/conversation";
import { account } from "../account/port";
import microphone from "./microphone.js?worker&url";

type Options = {
	idea: string;
	question: string;
	language: ConversationLanguage;
	listening: () => void;
	prompt: (text: string) => void;
	words: (draft: string) => void;
	practice: () => void;
	done: (notice: string) => void;
};

export function startSession(options: Options) {
	const controller = new AbortController();
	const { signal } = controller;
	const user = account;
	let socket: WebSocket | undefined;
	let stream: MediaStream | undefined;
	let audio: AudioContext | undefined;
	let capture: AudioWorkletNode | undefined;
	let cursor = 0;
	const sources = new Set<AudioBufferSourceNode>();
	const responses: string[] = [];
	const asked = new Set<string>();
	let lastTurn = "";
	let spokenTurns = 0;
	let receivingAudio = false;
	let practice = false;
	function markPractice() {
		if (practice) return;
		practice = true;
		options.practice();
	}
	function interrupt() {
		for (const src of sources) src.stop();
		sources.clear();
		cursor = 0;
	}
	function send(type: string, props: object = {}) {
		if (socket?.readyState === WebSocket.OPEN)
			socket.send(
				JSON.stringify({
					type,
					origin: "client",
					timestamp: Date.now() / 1000,
					...props,
				}),
			);
	}
	function stop(notice = "", silent = false) {
		if (signal.aborted) return;
		controller.abort();
		window.clearTimeout(timer);
		window.clearTimeout(connectTimer);
		window.removeEventListener("pagehide", hide);
		document.removeEventListener("visibilitychange", visibility);
		if (capture) {
			capture.port.onmessage = null;
			capture.disconnect();
		}
		for (const track of stream?.getTracks() ?? []) track.stop();
		interrupt();
		void audio?.close().catch(() => {});
		if (socket) {
			socket.onmessage = socket.onopen = socket.onclose = socket.onerror = null;
			try {
				send("client.action.interaction_end");
			} finally {
				socket.close();
			}
		}
		// Even closing the panel cannot turn an unverified prompt into a scored answer.
		if (spokenTurns > asked.size || responses.length > asked.size)
			markPractice();
		if (!silent) options.done(notice);
	}
	const failed = () =>
		stop("Call interrupted. Review your draft or type your answer.");
	const hide = () => stop("Call ended when you left the page.");
	const visibility = () => {
		if (document.hidden) hide();
	};
	const timer = window.setTimeout(
		() => stop("The one-minute conversation has ended."),
		60000,
	);
	const connectTimer = window.setTimeout(
		() => stop("Couldn’t connect. Try the recorded questions instead."),
		18000,
	);
	window.addEventListener("pagehide", hide);
	document.addEventListener("visibilitychange", visibility);

	function play(encoded: string) {
		if (!audio || !encoded) return;
		const raw = atob(encoded);
		if (raw.length > 320000 || raw.length % 2) throw Error();
		const samples = new Int16Array(
			Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer,
		);
		const buffer = audio.createBuffer(1, samples.length, 16000);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < samples.length; i++) data[i] = samples[i]! / 32768;
		const source = audio.createBufferSource();
		source.buffer = buffer;
		source.connect(audio.destination);
		source.onended = () => sources.delete(source);
		sources.add(source);
		cursor = Math.max(audio.currentTime, cursor);
		source.start(cursor);
		cursor += buffer.duration;
		if (!receivingAudio) spokenTurns++;
		receivingAudio = true;
	}

	function incoming(event: MessageEvent) {
		if (signal.aborted) return;
		try {
			if (typeof event.data !== "string" || event.data.length > 500000)
				throw Error();
			const data = JSON.parse(event.data);
			switch (data.type) {
				case "server.system.ping":
					return send("client.system.pong", { event_id: data.event_id });
				case "server.event.user_interrupt":
					receivingAudio = false;
					return interrupt();
				case "server.action.interaction_end":
					return stop();
				case "server.media.audio_chunk":
					if (data.sample_rate && data.sample_rate !== 16000) throw Error();
					if (data.status === "failed") return failed();
					play(data.audio_base64);
					if (data.status === "completed") receivingAudio = false;
					return;
				case "server.event.transcription": {
					const text =
						typeof data.content === "string" ? data.content.trim() : "";
					if (!text) return;
					if (text.length > 4000) {
						markPractice();
						return failed();
					}
					const turn = data.role + " " + text;
					if (turn === lastTurn) return;
					lastTurn = turn;
					if (data.role === "user") {
						receivingAudio = false;
						if (asked.size <= responses.length || spokenTurns > asked.size)
							markPractice();
						responses.push(text);
						options.words(responses.join(" "));
						if (responses.length >= 2) stop();
						return;
					}
					// Only two reviewed bot turns qualify for independent recall.
					// A hint or ambiguous speaker attribution can never become an answer.
					if (
						data.role !== "bot" ||
						asked.size !== responses.length ||
						text !==
							(asked.size === 0
								? options.question
								: followUp[options.language]) ||
						asked.has(text)
					) {
						markPractice();
						return stop(
							"The conversation moved beyond the question. This is practice only.",
						);
					}
					asked.add(text);
					options.prompt(text);
				}
			}
		} catch {
			failed();
		}
	}
	async function connect() {
		try {
			if (!user?.owner) throw Error();
			audio = new AudioContext({ sampleRate: 16000 });
			await audio.resume();
			signal.throwIfAborted();
			stream = await navigator.mediaDevices.getUserMedia({
				audio: {
					channelCount: 1,
					noiseSuppression: true,
					echoCancellation: true,
				},
			});
			if (signal.aborted) {
				for (const track of stream.getTracks()) track.stop();
				return;
			}
			for (const track of stream.getTracks()) track.onended = failed;
			await audio.audioWorklet.addModule(microphone);
			await user.flush();
			signal.throwIfAborted();
			if (account !== user) throw Error();
			const response = await fetch("/v1/recall/conversation", {
				method: "POST",
				signal,
				cache: "no-store",
				redirect: "error",
				headers: { "x-reader": user.owner, "content-type": "application/json" },
				body: JSON.stringify({
					idea: options.idea,
					language: options.language,
				}),
			});
			if (!response.ok)
				return stop(
					response.status === 409
						? "This question is no longer due."
						: "Live conversation unavailable. You can use the recorded questions.",
				);
			const session = await response.json();
			signal.throwIfAborted();
			const url = new URL(session.url);
			if (
				url.protocol !== "wss:" ||
				!url.hostname.endsWith(".sarvam.ai") ||
				url.username ||
				url.password ||
				url.port ||
				url.hash ||
				session.question !== options.question ||
				session.followUp !== followUp[options.language] ||
				session.language !== options.language
			)
				throw Error();
			const input = audio.createMediaStreamSource(stream);
			capture = new AudioWorkletNode(audio, "reading-microphone");
			const node = capture;
			socket = new WebSocket(session.url);
			socket.onerror = socket.onclose = failed;
			socket.onmessage = incoming;
			socket.onopen = () => {
				if (signal.aborted) return;
				window.clearTimeout(connectTimer);
				send("client.action.interaction_start", {
					initial_language_name:
						options.language === "hi" ? "Hindi" : "English",
					initial_bot_message: session.question,
					agent_variables: {
						question: session.question,
						follow_up: session.followUp,
					},
				});
				node.port.onmessage = ({ data }) => {
					if (signal.aborted || !socket) return;
					if (socket.bufferedAmount > 128000) return failed();
					send("client.media.audio_chunk", {
						audio_base64: btoa(String.fromCharCode(...new Uint8Array(data))),
						format: "audio/wav",
						sample_rate: 16000,
					});
				};
				input.connect(node);
				// The processor emits silence to this output. Only the remote audio plays.
				if (audio) node.connect(audio.destination);
				options.listening();
			};
		} catch (error) {
			if (error instanceof DOMException && error.name === "NotAllowedError")
				stop("Microphone blocked. You can still type.");
			else failed();
		}
	}
	void connect();
	return { end: () => stop(), cancel: () => stop("", true) };
}
