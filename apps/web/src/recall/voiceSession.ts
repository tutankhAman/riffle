import { type ConversationLanguage, followUp } from "@riffle/core/conversation";
import {
	type NarrationLocale,
	narrationLanguages,
} from "@riffle/core/languages";
import { account } from "../account/port";
import { previewSpeech } from "../pico/captions";
import microphone from "./microphone.js?worker&url";

type Options = {
	listening: () => void;
	done: (notice: string) => void;
} & (
	| {
			pico?: false;
			notices: Record<
				| "failed"
				| "timeout"
				| "offTopic"
				| "unavailable"
				| "expired"
				| "blocked"
				| "ended",
				string
			>;
			language: ConversationLanguage;
			idea: string;
			question: string;
			prompt: (text: string) => void;
			words: (draft: string) => void;
			practice: () => void;
	  }
	| {
			pico: true;
			speaking?: (active: boolean) => void;
			replying: (active: boolean) => void;
			language: NarrationLocale;
			request: (signal: AbortSignal) => Promise<Response>;
			preview: (text: string) => void;
			transcript: (
				role: "user" | "bot",
				text: string,
				replace: boolean,
				partial?: boolean,
			) => void;
	  }
);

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
	let chunks = "";
	let localIndex = -1;
	let finalizedIndex = -1;
	let awaitingBotTranscript = false;
	let pending: "user" | "bot" | undefined;
	// Some voice sessions send a complete line while its audio is still
	// playing. Reveal those words progressively. Real deltas bypass pacing.
	let finishLine: (() => void) | undefined;
	function displayLine(
		text: string,
		write: (line: string, replace: boolean) => void,
	) {
		const words = text.match(/\S+\s*/gu) ?? [];
		if (
			words.length < 4 ||
			window.matchMedia("(prefers-reduced-motion: reduce)").matches
		) {
			write(text, false);
			return;
		}
		let count = 3;
		write(words.slice(0, count).join("").trimEnd(), false);
		const interval = window.setInterval(() => {
			count += Math.max(1, Math.ceil(words.length / 55));
			if (count >= words.length) finishLine?.();
			else write(words.slice(0, count).join("").trimEnd(), true);
		}, 140);
		finishLine = () => {
			window.clearInterval(interval);
			finishLine = undefined;
			if (!signal.aborted && options.pico) options.replying(false);
			if (!signal.aborted) write(text, true);
		};
	}
	function caption(
		role: "user" | "bot",
		text: string,
		partial = false,
		media = false,
	) {
		if (!options.pico || !text) return;
		if (text.length > 4000) return failed();
		if (role === "user") {
			activity();
			if (!partial) finalizedIndex = localIndex;
			receivingAudio = false;
		}
		options.preview("");
		// A completed media stream may be followed by its punctuated transcript.
		const reconcile = role === "bot" && !media && awaitingBotTranscript;
		awaitingBotTranscript = media && !partial;
		const turn = role + " " + text;
		if (turn === lastTurn && !pending) return;
		finishLine?.();
		if (role === "bot" && !partial && pending !== "bot" && !reconcile && !media)
			displayLine(text, (line, replace) =>
				options.transcript("bot", line, replace),
			);
		else options.transcript(role, text, reconcile || pending === role, partial);
		options.replying(role === "bot" && (partial || !!finishLine));
		pending = partial ? role : undefined;
		lastTurn = turn;
		if (!partial || role === "user") chunks = "";
	}
	let spokenTurns = 0;
	let receivingAudio = false;
	// Packet boundaries and short pauses inside a sentence aren't speaker changes.
	let speakerRelease = 0;
	function clearSpeaker() {
		window.clearTimeout(speakerRelease);
		if (options.pico && !signal.aborted) options.speaking?.(false);
	}
	let practice = false;
	function markPractice() {
		if (practice) return;
		practice = true;
		if (!options.pico) options.practice();
	}
	function interrupt() {
		finishLine?.();
		for (const src of sources) src.stop();
		sources.clear();
		clearSpeaker();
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
		finishLine?.();
		controller.abort();
		window.clearTimeout(timer);
		window.clearTimeout(renewal);
		window.clearTimeout(deadline);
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
		stop(
			options.pico
				? "Call interrupted. You can still type."
				: options.notices.failed,
		);
	const hide = () =>
		stop(
			options.pico
				? "Call ended when you left the page."
				: options.notices.ended,
		);
	const visibility = () => {
		if (document.hidden) hide();
	};
	let timer = 0,
		renewal = 0,
		deadline = 0,
		lastSound = 0;
	let ticket = "";
	let paidThrough = 0,
		waitingForSound = false;
	function activity() {
		if (!options.pico || signal.aborted) return;
		lastSound = performance.now();
		if (waitingForSound) {
			waitingForSound = false;
			void renew();
		}
	}
	function measure(samples: Int16Array) {
		if (!options.pico) return;
		let energy = 0;
		for (const n of samples) energy += n * n;
		// Only microphone activity extends a call. Provider audio may include background sound.
		if (energy > samples.length * 420 * 420) activity();
	}
	function checkSilence() {
		const remaining = 60000 - (performance.now() - lastSound);
		if (remaining <= 0) return stop("Call ended after a minute of silence.");
		timer = window.setTimeout(checkSilence, Math.ceil(remaining));
	}
	function exhausted() {
		stop("Voice allowance reached. You can still type.");
	}
	async function renew() {
		try {
			const response = await fetch("/v1/pico/minute", {
				method: "POST",
				headers: {
					"x-pico-minute": ticket,
					...(user?.owner ? { "x-reader": user.owner } : {}),
				},
				redirect: "error",
				signal,
			});
			if (signal.aborted) return;
			if (!response.ok) return exhausted();
			ticket = response.headers.get("x-pico-minute") ?? "";
			if (!ticket) return exhausted();
			window.clearTimeout(deadline);
			reserveNext();
		} catch {
			exhausted();
		}
	}
	function reserveNext() {
		paidThrough = (paidThrough || performance.now()) + 60000;
		const left = paidThrough - performance.now();
		deadline = window.setTimeout(() => {
			if (performance.now() - lastSound >= 60000) checkSilence();
			else exhausted();
		}, left);
		renewal = window.setTimeout(() => {
			if (lastSound + 60000 <= paidThrough) waitingForSound = true;
			else void renew();
		}, left - 3000);
	}
	if (!options.pico)
		timer = window.setTimeout(() => stop(options.notices.timeout), 60000);
	const connectTimer = window.setTimeout(
		() =>
			stop(
				options.pico
					? "Couldn’t reach Pico. Try again later."
					: options.notices.unavailable,
			),
		18000,
	);
	window.addEventListener("pagehide", hide);
	document.addEventListener("visibilitychange", visibility);

	function play(encoded: string, rate: number) {
		if (!audio || !encoded) return;
		const raw = atob(encoded);
		if (raw.length > 320000 || raw.length % 2) throw Error();
		const samples = new Int16Array(
			Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer,
		);

		const buffer = audio.createBuffer(1, samples.length, rate);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < samples.length; i++) data[i] = samples[i]! / 32768;
		const source = audio.createBufferSource();
		source.buffer = buffer;
		source.connect(audio.destination);
		source.onended = () => {
			if (sources.delete(source) && !sources.size && options.pico) {
				if (!receivingAudio) finishLine?.();
				speakerRelease = window.setTimeout(clearSpeaker, 550);
			}
		};
		if (!sources.size && options.pico) {
			window.clearTimeout(speakerRelease);
			options.speaking?.(true);
		}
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
				case "server.media.text_chunk":
					if (!options.pico) return;
					if (data.status === "failed") return failed();
					if (typeof data.text === "string") chunks += data.text;
					if (chunks.length > 4000) return failed();
					return caption(
						"bot",
						chunks.trim(),
						data.status !== "completed",
						true,
					);
				case "server.media.text":
					if (options.pico && typeof data.text === "string")
						caption("bot", data.text.trim(), false, true);
					return;
				case "server.event.user_interrupt":
					chunks = "";
					awaitingBotTranscript = false;
					if (pending === "bot") pending = undefined;
					if (options.pico) options.replying(false);
					receivingAudio = false;
					return interrupt();
				case "server.action.interaction_end":
					return stop();
				case "server.media.audio_chunk": {
					const rate = Number(data.sample_rate || 16000);
					if (![8000, 16000, 22050, 24000, 44100, 48000].includes(rate))
						throw Error();
					if (data.status === "failed") return failed();
					play(data.audio_base64, rate);
					if (data.status === "completed") {
						receivingAudio = false;
						if (!sources.size) finishLine?.();
					}
					return;
				}
				case "server.event.transcription": {
					const text =
						typeof data.content === "string" ? data.content.trim() : "";
					if (!text) return;
					if (text.length > 4000) {
						markPractice();
						return failed();
					}
					if (options.pico) {
						if (data.role === "user" || data.role === "bot")
							caption(
								data.role,
								text,
								data.is_final === false || data.status === "pending",
							);
						return;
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
						return stop(options.notices.offTopic);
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
			if (!options.pico && !user?.owner) throw Error();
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
			if (!options.pico) await user?.flush();
			signal.throwIfAborted();
			if (account !== user) throw Error();
			const response = options.pico
				? await options.request(signal)
				: await fetch("/v1/recall/conversation", {
						method: "POST",
						signal,
						cache: "no-store",
						redirect: "error",
						headers: {
							"x-reader": user!.owner!,
							"content-type": "application/json",
						},
						body: JSON.stringify({
							idea: options.idea,
							language: options.language,
						}),
					});
			if (!response.ok)
				return stop(
					options.pico
						? response.status === 429
							? "Please wait a minute before calling again."
							: "Voice is unavailable. Try typing instead."
						: response.status === 409
							? options.notices.expired
							: options.notices.unavailable,
				);
			const session = await response.json();
			signal.throwIfAborted();
			const url = new URL(session.url);
			if (options.pico) ticket = session.minute;
			if (
				url.protocol !== "wss:" ||
				!url.hostname.endsWith(".sarvam.ai") ||
				url.username ||
				url.password ||
				url.port ||
				url.hash ||
				(options.pico
					? !session.variables ||
						typeof session.question !== "string" ||
						typeof ticket !== "string" ||
						ticket.length !== 36
					: session.question !== options.question ||
						session.followUp !== followUp[options.language]) ||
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
				if (options.pico) {
					activity();
					checkSilence();
					reserveNext();
					const track = stream?.getAudioTracks()[0];
					if (track)
						void previewSpeech(
							track,
							options.language,
							signal,
							(text, index) => {
								localIndex = index;
								if (index > finalizedIndex && pending !== "user")
									options.preview(text);
							},
						);
				}
				send("client.action.interaction_start", {
					initial_language_name: narrationLanguages[options.language],
					initial_bot_message: session.question,
					agent_variables: options.pico
						? session.variables
						: {
								question: session.question,
								follow_up: session.followUp,
							},
				});
				node.port.onmessage = ({ data }) => {
					if (signal.aborted || !socket) return;
					if (options.pico) measure(new Int16Array(data));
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
				stop(
					options.pico
						? "Microphone blocked. You can still type."
						: options.notices.blocked,
				);
			else failed();
		}
	}
	void connect();
	return { end: () => stop(), cancel: () => stop("", true) };
}
