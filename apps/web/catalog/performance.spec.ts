import { expect, test, type Page } from "@playwright/test";

const profile = { latencyMs: 60, downMbps: 9, upMbps: 1.5 };
const audio = process.env.RIFFLE_TEST_AUDIO === "true";
const round = (value: number) => Math.round(value * 10) / 10;

function stats(samples: number[]) {
	if (!samples.length) throw Error("Missing benchmark samples");
	const sorted = [...samples].sort((a, b) => a - b);
	const percentile = (p: number) =>
		round(sorted[Math.ceil(p * sorted.length) - 1]!);
	return {
		n: sorted.length,
		min: round(sorted[0]!),
		p50: percentile(0.5),
		p75: percentile(0.75),
		p95: percentile(0.95),
		max: percentile(1),
	};
}

// Use the browser clock throughout. The second animation frame allows a paint
// between observing the usable card and recording its timestamp.
function observeStartup(withAudio: boolean) {
	if (location.protocol === "about:") return;
	localStorage.clear();
	if (!withAudio) localStorage.setItem("riffle:mute-hooks", "true");
	sessionStorage.clear();
	sessionStorage.setItem("riffle:guest-invite:v1", "shown");
	performance.setResourceTimingBufferSize(1000);
	const observer = new MutationObserver(() => {
		const heading = document.querySelector('[data-active="true"] h1');
		if (
			!heading?.textContent?.trim() ||
			!heading.getClientRects().length ||
			!document.querySelector('[data-active="true"] a[href^="/read/"]') ||
			!document.querySelector('button[aria-label="Next story"]:enabled')
		)
			return;
		observer.disconnect();
		requestAnimationFrame(() =>
			requestAnimationFrame(() => performance.mark("usable")),
		);
	});
	observer.observe(document, {
		childList: true,
		subtree: true,
		attributes: true,
	});
}

function feedTimes() {
	return (
		performance.getEntriesByType("resource") as PerformanceResourceTiming[]
	)
		.filter((entry) => new URL(entry.name).pathname === "/v1/feed")
		.map((entry) => {
			const app = entry.serverTiming.find((item) => item.name === "app");
			if (!app) throw Error("Feed lacks Server-Timing app duration");
			return { app: app.duration, total: entry.duration };
		});
}

async function preloadedPlayback(page: Page) {
	const active = page.locator('[data-active="true"]');
	await active.getByRole("button", { name: "Card settings" }).click();
	await active.getByRole("button", { name: "Pause", exact: true }).click();
	const listen = active.getByRole("button", { name: "Listen", exact: true });
	await listen.evaluate((button) => {
		button.addEventListener("click", () => performance.mark("listen"), {
			capture: true,
			once: true,
		});
		document.addEventListener("playing", () => performance.mark("playing"), {
			capture: true,
			once: true,
		});
	});
	await listen.click();
	await expect(
		active.getByRole("button", { name: "Pause", exact: true }),
	).toBeVisible();
	await active.getByRole("button", { name: "Pause", exact: true }).click();
	return page.evaluate(
		() => performance.measure("preloaded", "listen", "playing").duration,
	);
}

async function offlineSwipe(page: Page) {
	const start = await page.evaluate(() => {
		const rail = document.querySelector(".rail")!;
		const rect = rail
			.querySelector('[data-active="true"] .print.panel')!
			.getBoundingClientRect();
		const before = document.querySelector(
			'[data-active="true"] a[href^="/read/"]',
		)!;
		for (let y = rect.top + rect.height * 0.75; y > rect.top + 90; y -= 15) {
			for (let x = rect.left + 30; x < rect.right - 25; x += 20) {
				const target = document.elementFromPoint(x, y);
				if (
					!target ||
					!rail.contains(target) ||
					target.closest("button,a,input,select,h1,.setup")
				)
					continue;
				rail.addEventListener(
					"pointerup",
					() => {
						performance.mark("released");
						function painted() {
							const current = document.querySelector(
								'[data-active="true"] a[href^="/read/"]',
							);
							if (!current || current === before)
								requestAnimationFrame(painted);
							else requestAnimationFrame(() => performance.mark("swiped"));
						}
						requestAnimationFrame(painted);
					},
					{ capture: true, once: true },
				);
				return { x, y };
			}
		}
		throw Error("No drag target");
	});
	await page.context().setOffline(true);
	try {
		await page.mouse.move(start.x, start.y);
		await page.mouse.down();
		await page.mouse.move(start.x, start.y - 85, { steps: 5 });
		await page.mouse.up();
		await page.waitForFunction(
			() => performance.getEntriesByName("swiped").length > 0,
			null,
			{ timeout: 3000 },
		);
		return await page.evaluate(
			() => performance.measure("swipe", "released", "swiped").duration,
		);
	} finally {
		await page.context().setOffline(false);
	}
}

// Synthetic click-to-paint samples are lab measurements, not field INP.
async function advance(count: number) {
	const frame = () =>
		new Promise<number>((resolve) => requestAnimationFrame(resolve));
	const link = () =>
		document.querySelector<HTMLAnchorElement>(
			'[data-active="true"] a[href^="/read/"]',
		)?.pathname;
	const times: number[] = [],
		frames: number[] = [];
	const seen = new Set([link()]);
	let last = await frame();
	async function step() {
		const now = await frame();
		frames.push(now - last);
		last = now;
	}
	let waits = 0;
	for (let i = 0; i < count; i++) {
		const button = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Next story"]',
		)!;
		if (button.disabled) waits++;
		const queued = performance.now();
		while (button.disabled) {
			if (performance.now() - queued > 5000)
				throw Error("Feed stalled at " + i);
			await step();
		}
		const before = link();
		const start = performance.now();
		button.click();
		do {
			await step();
			if (performance.now() - start > 3000)
				throw Error("Navigation stalled at " + i);
		} while (!link() || link() === before);
		await step();
		times.push(performance.now() - start);
		seen.add(link());
	}
	return {
		times,
		frames,
		waits,
		unique: seen.size,
		slides: document.querySelectorAll(".slide").length,
	};
}

if (process.env.RIFFLE_BENCHMARK === "true") {
	test("prepared catalog Chromium lab benchmark", async ({
		page,
		browserName,
		browser,
	}, info) => {
		test.skip(
			browserName !== "chromium" ||
				!["desktop", "phone"].includes(info.project.name),
		);
		test.setTimeout(110000);
		const cdp = await page.context().newCDPSession(page);
		const memory = async () => {
			await cdp.send("HeapProfiler.collectGarbage");
			const { usedSize } = await cdp.send("Runtime.getHeapUsage");
			const { nodes, jsEventListeners } = await cdp.send(
				"Memory.getDOMCounters",
			);
			return { heapMiB: round(usedSize / 1048576), nodes, jsEventListeners };
		};
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		page.on("response", (response) => {
			if (response.url().endsWith("/v1/feed") && !response.ok())
				errors.push("Feed " + response.status());
		});
		await page.route("**/v1/audio/**", (route) => {
			if (route.request().method() === "GET") return route.continue();
			errors.push("Audio write blocked");
			return route.abort();
		});
		await cdp.send("Network.enable");
		await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
		await cdp.send("Network.emulateNetworkConditions", {
			offline: false,
			latency: profile.latencyMs,
			downloadThroughput: profile.downMbps * 125000,
			uploadThroughput: profile.upMbps * 125000,
		});
		await page.addInitScript(observeStartup, audio);
		const usable: number[] = [];
		const startupBytes: number[] = [];
		const initial = [];
		let playback: number | null = null;
		let editions = 0,
			ideas = 0;
		for (let i = 0; i < 5; i++) {
			if (i > 0) {
				const origin = new URL(page.url()).origin;
				await page.goto("about:blank");
				await cdp.send("Storage.clearDataForOrigin", {
					origin,
					storageTypes: "all",
				});
				await page.context().clearCookies();
			}
			const directory = page.waitForResponse("**/v1/directory");
			const clip = audio ? page.waitForResponse("**/v1/audio/*/en") : null;
			await page.goto("/", { waitUntil: "domcontentloaded" });
			await page.waitForFunction(
				() => performance.getEntriesByName("usable").length > 0,
			);
			usable.push(
				await page.evaluate(
					() => performance.getEntriesByName("usable")[0]!.startTime,
				),
			);
			startupBytes.push(
				await page.evaluate(() =>
					(
						performance.getEntriesByType(
							"resource",
						) as PerformanceResourceTiming[]
					)
						.filter(
							(e) =>
								e.name.endsWith(".js") &&
								e.responseEnd <=
									performance.getEntriesByName("usable")[0]!.startTime,
						)
						.reduce((sum, e) => sum + e.encodedBodySize, 0),
				),
			);
			const feed = await page.evaluate(feedTimes);
			expect(feed).toHaveLength(1);
			initial.push(feed[0]!);
			const catalog: { items: unknown[] }[] = await (await directory).json();
			editions = catalog.length;
			ideas = catalog.reduce((total, row) => total + row.items.length, 0);
			if (clip) {
				const response = await clip;
				expect(response.status()).toBe(200);
				expect(await response.finished()).toBeNull();
				// Finish each probe before navigating so a late response cannot match the next sample.
				if (i === 4) {
					playback = round(await preloadedPlayback(page));
					await page
						.getByRole("button", { name: "Mute hooks", exact: true })
						.click();
				}
			}
		}
		await cdp.send("Network.emulateNetworkConditions", {
			offline: false,
			latency: 0,
			downloadThroughput: -1,
			uploadThroughput: -1,
		});
		await page.evaluate(() => document.fonts.ready.then(() => true));
		const swipe = await offlineSwipe(page);
		const before = await memory();
		const session = await page.evaluate(advance, 150);
		const after = await memory();
		const warm = (await page.evaluate(feedTimes)).slice(1);
		expect(warm.length).toBeGreaterThanOrEqual(10);
		expect(session.unique).toBe(151);
		expect(session.slides).toBeLessThanOrEqual(3);
		expect(errors).toEqual([]);
		console.log(
			"RIFFLE_BENCHMARK " +
				JSON.stringify({
					project: info.project.name,
					viewport: page.viewportSize(),
					chromium: browser.version(),
					editions,
					ideas,
					browserCache: "disabled",
					dbWarmth: "unknown",
					profile,
					usableMs: usable.map(round),
					startupBytes,
					initialFeedMs: initial.map(({ app, total }) => ({
						app: round(app),
						total: round(total),
					})),
					localContinuationMs: {
						app: stats(warm.map((v) => v.app)),
						total: stats(warm.map((v) => v.total)),
					},
					preloadedPlayMs: playback,
					offlineDragReleaseMs: round(swipe),
					localClickMs: stats(session.times),
					unique: session.unique,
					waits: session.waits,
					slides: session.slides,
					frameMs: stats(session.frames),
					over60HzBudget: session.frames.filter((t) => t > 16.7).length,
					missed60HzFrames: session.frames.reduce(
						(n, t) => n + Math.max(0, Math.round((t * 60) / 1000) - 1),
						0,
					),
					postGC: { before, after },
					errors: errors.length,
				}),
		);
		if (process.env.RIFFLE_ENFORCE_BUDGETS === "true") {
			expect(stats(usable).p50).toBeLessThan(500);
			expect(stats(warm.map((v) => v.total)).p95).toBeLessThan(150);
			expect(stats(session.times).p50).toBeLessThan(50);
			expect(session.waits).toBe(0);
		}
	});
}

// Routing disables Chromium's HTTP cache. Keep repeat visits in a separate
// test and use a fresh context for each pair, retaining only the first visit.
if (process.env.RIFFLE_BENCHMARK === "true") {
	test("returning guest and artwork benchmark", async ({
		browser,
		browserName,
		baseURL,
	}, info) => {
		test.skip(
			browserName !== "chromium" ||
				!["desktop", "phone"].includes(info.project.name),
		);
		const pairs = [];
		for (let i = 0; i < 5; i++) {
			const context = await browser.newContext({
				baseURL: baseURL!,
				viewport: info.project.use.viewport!,
			});
			try {
				const page = await context.newPage();
				const cdp = await context.newCDPSession(page);
				await cdp.send("Network.enable");
				await cdp.send("Network.emulateNetworkConditions", {
					offline: false,
					latency: profile.latencyMs,
					downloadThroughput: profile.downMbps * 125000,
					uploadThroughput: profile.upMbps * 125000,
				});
				await page.addInitScript(observeStartup, false);
				const pair = [];
				for (const path of ["/", "/discover"]) {
					const feed = page.waitForResponse("**/v1/feed");
					await page.goto(path, { waitUntil: "domcontentloaded" });
					const body = await (await feed).json();
					await page.waitForFunction(
						() => performance.getEntriesByName("usable").length > 0,
					);
					const href = await page
						.locator('[data-active="true"] a[href^="/read/"]')
						.getAttribute("href");
					expect(href).toBe("/read/" + body.cards[0].id);
					expect(body.cards).toHaveLength(15);
					const result = await page.evaluate(async () => {
						const usable = performance.getEntriesByName("usable")[0]!.startTime;
						const art = document.querySelector<HTMLImageElement>(
							'[data-active="true"] img.print',
						);
						const directory = (
							performance.getEntriesByType(
								"resource",
							) as PerformanceResourceTiming[]
						).find((r) => r.name.endsWith("/v1/directory"));
						const decoded = art
							? await Promise.race([
									art
										.decode()
										.then(() => Math.round(performance.now()))
										.catch(() => null),
									new Promise<null>((resolve) =>
										setTimeout(() => resolve(null), 3000),
									),
								])
							: null;
						return {
							usable: Math.round(usable),
							decodedBy: decoded,
							directoryTransfer: directory?.transferSize,
						};
					});
					pair.push(result);
					if (path === "/") await page.waitForTimeout(400);
				}
				pairs.push(pair);
			} finally {
				await context.close();
			}
		}
		console.log(
			"RIFFLE_RETURN " +
				JSON.stringify({ project: info.project.name, profile, pairs }),
		);
	});
}
