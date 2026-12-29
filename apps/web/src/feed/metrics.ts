// Collect one numeric sample per opted-in navigation. No route, reader,
// edition, query strings, error messages or event history leave the page.
type Sample = Partial<
	Record<
		| "usable"
		| "art"
		| "change"
		| "stalls"
		| "errors"
		| "api"
		| "server"
		| "heap"
		| "LCP"
		| "INP"
		| "CLS",
		number
	>
>;
let sample: Sample | undefined;
let changeStart: number | undefined;
export function startMetrics() {
	const rate = Number(import.meta.env.VITE_DISCOVER_SAMPLE_RATE);
	if (
		!(rate > 0 && rate <= 1) ||
		Math.random() >= rate ||
		navigator.doNotTrack === "1" ||
		document.hidden ||
		!/^\/(discover)?$/.test(location.pathname)
	)
		return;
	const data: Sample = { stalls: 0, errors: 0 };
	sample = data;
	const error = () => {
		if (sample) data.errors = (data.errors ?? 0) + 1;
	};
	window.addEventListener("error", error);
	window.addEventListener("unhandledrejection", error);
	void import("web-vitals")
		.then(({ onCLS, onINP, onLCP }) => {
			onCLS(({ value }) => {
				data.CLS = Math.round(value * 1000);
			});
			onINP(({ value }) => {
				data.INP = Math.round(value);
			});
			onLCP(({ value }) => {
				data.LCP = Math.round(value);
			});
		})
		.catch(() => {});
	function flush() {
		if (!document.hidden || !sample) return;
		sample = undefined;
		document.removeEventListener("visibilitychange", flush);
		window.removeEventListener("error", error);
		window.removeEventListener("unhandledrejection", error);
		// Allow web-vitals to finalize its hidden-page measurements first.
		Promise.resolve().then(() => {
			const resources = performance.getEntriesByType(
				"resource",
			) as PerformanceResourceTiming[];
			for (const entry of resources) {
				if (entry.name !== location.origin + "/v1/feed") continue;
				data.api = Math.max(data.api ?? 0, Math.round(entry.duration));
				const app = entry.serverTiming?.find((item) => item.name === "app");
				if (app)
					data.server = Math.max(data.server ?? 0, Math.round(app.duration));
			}
			const memory = (
				performance as Performance & { memory?: { usedJSHeapSize: number } }
			).memory;
			if (memory) data.heap = Math.round(memory.usedJSHeapSize / 1048576);
			void fetch("/v1/metrics/discover", {
				method: "POST",
				credentials: "omit",
				keepalive: true,
				headers: { "content-type": "application/json" },
				body: JSON.stringify(data),
			}).catch(() => {});
		});
	}
	document.addEventListener("visibilitychange", flush);
}
export function beginChange() {
	if (sample) changeStart = performance.now();
}
export function feedError() {
	if (sample) sample.errors = (sample.errors ?? 0) + 1;
}
export function cardPaint(waiting: boolean) {
	if (!sample) return;
	if (waiting) sample.stalls = (sample.stalls ?? 0) + 1;
	const start = changeStart;
	changeStart = undefined;
	requestAnimationFrame(() =>
		requestAnimationFrame(() => {
			if (!sample || document.hidden) return;
			if (start !== undefined)
				sample.change = Math.max(
					sample.change ?? 0,
					Math.round(performance.now() - start),
				);
			if (sample.usable !== undefined) return;
			const active = document.querySelector('.slide[data-active="true"]');
			if (
				!active?.querySelector("h1")?.getClientRects().length ||
				!active.querySelector('a[href^="/read/"]') ||
				!document.querySelector('[data-step="next"]:enabled')
			)
				return;
			sample.usable = Math.round(performance.now());
			const image = active.querySelector<HTMLImageElement>("img.print");
			if (image)
				void image
					.decode()
					.then(() => {
						if (sample && active.matches('[data-active="true"]'))
							sample.art = Math.round(performance.now());
					})
					.catch(() => {});
		}),
	);
}
