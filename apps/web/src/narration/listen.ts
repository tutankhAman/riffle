export function observePlayback(
	player: EventTarget & { readonly ended: boolean },
	page: EventTarget & { readonly hidden: boolean },
	complete: () => void,
) {
	const listeners = new AbortController();
	const options = { signal: listeners.signal };
	let state: "idle" | "requested" | "playing" | "counted" = "idle";
	function cancel() {
		if (state !== "counted") state = "idle";
	}
	player.addEventListener(
		"playing",
		() => {
			if (page.hidden) cancel();
			else if (state === "requested") state = "playing";
		},
		options,
	);
	player.addEventListener("error", cancel, options);
	player.addEventListener(
		"pause",
		() => {
			// A natural end can fire pause just before ended.
			if (!player.ended) cancel();
		},
		options,
	);
	page.addEventListener(
		"visibilitychange",
		() => {
			if (page.hidden) cancel();
		},
		options,
	);
	player.addEventListener(
		"ended",
		() => {
			if (state !== "playing" || !player.ended || page.hidden) return cancel();
			state = "counted";
			complete();
		},
		options,
	);
	return {
		start() {
			if (state !== "counted" && !page.hidden && !listeners.signal.aborted)
				state = "requested";
		},
		cancel,
		dispose() {
			cancel();
			listeners.abort();
		},
	};
}
