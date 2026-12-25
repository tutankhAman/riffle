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
	if (
		response.status !== 200 ||
		!/^audio\/(mpeg|mp3)(;|$)/i.test(response.headers.get("Content-Type") ?? "")
	)
		throw Error("Audio unavailable");
	const audio = await response.blob();
	if (!audio.size) throw Error("Empty recording");
	return audio;
}

// Called only for an explicit listen action after a confirmed cache miss.
export async function prepareHook(
	url: string,
	signal: AbortSignal,
	send: Send = fetch,
	wait: typeof pollDelay = pollDelay,
): Promise<Blob> {
	signal.throwIfAborted();
	const deadline = AbortSignal.any([signal, AbortSignal.timeout(75000)]);
	const response = await send(url, {
		method: "POST",
		signal: deadline,
		redirect: "error",
	});
	if (response.status !== 202 && response.status !== 200)
		throw Error("Audio unavailable");
	for (let attempt = 0; attempt < 40; attempt++) {
		if (attempt > 0 || response.status === 202) await wait(deadline);
		const audio = await probeHook(url, deadline, send);
		if (audio) return audio;
	}
	throw Error("Recording still pending");
}
