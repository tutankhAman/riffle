// A single segment is bounded by the server. Browsers without MP3 MSE support
// buffer just that segment. Callers revoke the object URL on replacement.
export async function streamAudio(
	player: HTMLAudioElement,
	response: Response,
	signal: AbortSignal,
) {
	signal.throwIfAborted();
	const type = "audio/mpeg";
	if (
		response.status !== 200 ||
		!/^audio\/(mpeg|mp3)(;|$)/i.test(
			response.headers.get("content-type") ?? "",
		) ||
		!response.body
	)
		throw Error("Audio unavailable");
	if (
		!window.MediaSource?.isTypeSupported(type) ||
		response.headers.has("content-length")
	) {
		const blob = await response.blob();
		signal.throwIfAborted();
		if (!blob.size) throw Error("Empty audio");
		player.src = URL.createObjectURL(blob);
		return;
	}
	const source = new MediaSource();
	const reader = response.body.getReader();
	const stop = () => {
		void reader.cancel().catch(() => {});
	};
	signal.addEventListener("abort", stop, { once: true });
	// Start playback after the first append while later frames continue arriving.
	let resolve!: () => void;
	let reject!: (reason: unknown) => void;
	const ready = new Promise<void>((done, fail) => {
		resolve = done;
		reject = fail;
	});
	const pump = async () => {
		const opened = until(source, "sourceopen", signal);
		player.preload = "auto";
		player.src = URL.createObjectURL(source);
		player.load();
		await opened;
		const buffer = source.addSourceBuffer(type);
		while (true) {
			const part = await reader.read();
			signal.throwIfAborted();
			if (part.done) break;
			if (!part.value.byteLength) continue;
			buffer.appendBuffer(part.value.slice());
			await until(buffer, "updateend", signal);
			if (buffer.buffered.length) resolve();
		}
		if (!buffer.buffered.length) throw Error("Empty audio");
		source.endOfStream();
	};
	void pump()
		.catch((error: unknown) => {
			stop();
			reject(error);
			if (!signal.aborted && source.readyState === "open") {
				try {
					source.endOfStream("network");
				} catch {
					player.pause();
				}
			}
		})
		.finally(() => signal.removeEventListener("abort", stop));
	return ready;
}

function until(target: EventTarget, event: string, signal: AbortSignal) {
	return new Promise<void>((resolve, reject) => {
		signal.throwIfAborted();
		const listeners = new AbortController();
		const finish = (e: Event) => {
			listeners.abort();
			if (e.type === event) resolve();
			else reject(signal.reason ?? Error("Media interrupted"));
		};
		const options = { signal: listeners.signal };
		target.addEventListener(event, finish, options);
		target.addEventListener("error", finish, options);
		signal.addEventListener("abort", finish, options);
		AbortSignal.timeout(15000).addEventListener("abort", finish, options);
	});
}
