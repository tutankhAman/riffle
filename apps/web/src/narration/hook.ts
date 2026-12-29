type Send = (url: string, init: RequestInit) => Promise<Response>;

function pollDelay(signal: AbortSignal) {
	return new Promise<void>((resolve, reject) => {
		signal.throwIfAborted();
		const timer = setTimeout(() => {
			signal.removeEventListener("abort", cancel);
			resolve();
		}, 1500);
		function cancel() {
			clearTimeout(timer);
			reject(signal.reason);
		}
		signal.addEventListener("abort", cancel, { once: true });
	});
}

function isAudio(response: Response) {
	return /^audio\/(mpeg|mp3)(;|$)/i.test(
		response.headers.get("Content-Type") ?? "",
	);
}

export async function probeHook(
	url: string,
	signal: AbortSignal,
	send: Send = fetch,
): Promise<Blob | null> {
	signal.throwIfAborted();
	const response = await send(url, {
		signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
		cache: "no-store",
		redirect: "error",
	});
	if (response.status === 404) return null;
	if (response.status !== 200 || !isAudio(response))
		throw Error("Audio unavailable");
	const audio = await response.blob();
	if (!audio.size) throw Error("Empty recording");
	return audio;
}

// Only the settled, unmuted card or a manual play may synthesize a cache miss.
export async function prepareHook(
	url: string,
	signal: AbortSignal,
	send: Send = fetch,
	wait: typeof pollDelay = pollDelay,
): Promise<Blob | Response> {
	signal.throwIfAborted();
	const deadline = AbortSignal.any([signal, AbortSignal.timeout(75000)]);
	const response = await send(url, {
		method: "POST",
		signal: deadline,
		redirect: "error",
	});
	if (response.status === 200 && isAudio(response)) return response;
	if (response.status !== 202 && response.status !== 200)
		throw Error("Audio unavailable");
	for (let attempt = 0; attempt < 40; attempt++) {
		if (attempt > 0 || response.status === 202) await wait(deadline);
		const audio = await probeHook(url, deadline, send);
		if (audio) return audio;
	}
	throw Error("Recording still pending");
}

// One short-lived clip in memory for the very next public card. Only the
// foreground player can authorize synthesis. Never persist a response or miss.
export function nextRecording(send: Send = fetch) {
	let slot:
		| {
				url: string;
				controller: AbortController;
				clip: Promise<Blob | null>;
				expires: number;
		  }
		| undefined;
	let expiry: ReturnType<typeof setTimeout> | undefined;
	function clear() {
		clearTimeout(expiry);
		slot?.controller.abort();
		slot = undefined;
	}
	function warm(url: string) {
		if (slot?.url === url && slot.expires > performance.now()) return;
		clear();
		const controller = new AbortController();
		const clip = probeHook(url, controller.signal, send).catch(() => null);
		expiry = setTimeout(clear, 15000);
		slot = { url, controller, clip, expires: performance.now() + 15000 };
	}
	async function take(url: string, signal: AbortSignal) {
		const current = slot;
		if (current?.url === url && current.expires > performance.now()) {
			clearTimeout(expiry);
			slot = undefined;
			const cancel = () => current.controller.abort();
			signal.addEventListener("abort", cancel, { once: true });
			try {
				const clip = await current.clip;
				signal.throwIfAborted();
				if (clip) return clip;
			} finally {
				signal.removeEventListener("abort", cancel);
			}
		}
		return probeHook(url, signal, send);
	}
	return { warm, take, clear };
}
