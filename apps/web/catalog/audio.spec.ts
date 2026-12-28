import { nextStory } from "../e2e/navigation";
import { fileURLToPath } from "node:url";
import { expect, test, type Route } from "@playwright/test";

const endpoint = "**/v1/audio/**";
function clip(route: Route) {
	const lang = route.request().url().endsWith("/hi") ? "hi" : "en";
	const path = fileURLToPath(
		new URL("../public/audio/david-" + lang + "-hook.mp3", import.meta.url),
	);
	return route.fulfill({ status: 200, contentType: "audio/mpeg", path });
}

test("Discover shows every Bulbul language and remembers the translated selection", async ({
	page,
}) => {
	await page.addInitScript(() =>
		localStorage.setItem("riffle:mute-hooks", "true"),
	);
	await page.route(endpoint, (route) => {
		expect(route.request().url()).toMatch(/\/ta\?part=card$/);
		return route.fulfill({ json: { hook: "இது என்ன?" } });
	});
	await page.goto("/");
	const active = page.locator('[data-active="true"]');
	await active.getByLabel("Card settings").click();
	const language = active.getByLabel("Card language");
	await language.click();
	const choices = active.getByLabel("Choose language");
	await expect(choices.getByRole("button")).toHaveText([
		"English",
		"हिन्दी",
		"Bengali",
		"Tamil",
		"Telugu",
		"Kannada",
		"Malayalam",
		"Marathi",
		"Gujarati",
		"Punjabi",
		"Odia",
	]);
	const tamil = choices.getByRole("button", { name: "Tamil" });
	await tamil.click();
	await expect(active.locator("h1:lang(ta)")).toHaveText("இது என்ன?");
	await expect(language).toHaveText("Tamil");
	await language.click();
	await expect(tamil).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("Escape");
	await expect(choices).toBeHidden();
	await expect(language).toBeFocused();
});

test("card text and narration switch together and speed carries across cards", async ({
	page,
}) => {
	const requests: string[] = [];
	await page.route(endpoint, (route) => {
		const request = route.request();
		// Opening the book carries the language forward and requests the translated page.
		if (new URL(request.url()).searchParams.get("part") === "translation") {
			expect(new URL(request.url()).pathname).toMatch(/\/hi$/);
			return route.fulfill({ json: { text: "यह हिन्दी का पाठ है। ".repeat(8) } });
		}
		requests.push(request.method() + " " + new URL(request.url()).pathname);
		return clip(route);
	});
	await page.goto("/");
	const active = page.locator('[data-active="true"]');
	const listen = active.getByRole("button", { name: "Listen" });
	const pause = active.getByRole("button", { name: "Pause" });
	const settings = active.getByRole("button", { name: "Card settings" });
	const audio = active.locator("audio");
	await expect(audio).toHaveAttribute("data-speaking", "true");
	await expect(active.locator(".setup")).toHaveCSS(
		"background-color",
		"rgba(0, 0, 0, 0)",
	);
	await expect(active.getByLabel("Card language")).toBeHidden();
	const speaker = active.getByRole("button", {
		name: "Mute hooks",
		exact: true,
	});
	const rect = (await speaker.boundingBox())!;
	const setup = (await active.locator(".setup").boundingBox())!;
	if (await active.locator(".desktop-actions").isVisible()) {
		// Desktop controls sit in a separate strip beside the card.
		expect(rect.x).toBeGreaterThan(setup.x + setup.width);
		await expect(speaker).toBeInViewport({ ratio: 1 });
	} else {
		expect(rect.y + rect.height).toBeLessThan(setup.y);
		expect(rect.x).toBeGreaterThan(setup.x + setup.width * 0.7);
	}
	const href = await active.locator('[href^="/read/"]').getAttribute("href");
	const prefix = "GET /v1/audio/" + href?.split("/").at(-1);
	await expect.poll(() => requests).toEqual([prefix + "/en"]);
	await settings.click();
	await pause.click();
	await active.getByLabel("Playback speed").selectOption("1.25");
	await active.getByLabel("Seek narration").press("Home");
	const original = await audio.elementHandle();
	await listen.click();
	await expect(pause).toBeVisible();
	await audio.evaluate((node: HTMLAudioElement) => {
		node.currentTime = node.duration * 0.85;
	});
	await expect(active.locator("h1")).toHaveCSS(
		"background-color",
		"rgba(0, 0, 0, 0)",
	);
	await active.getByLabel("Card language").click();
	await active
		.getByLabel("Choose language")
		.getByRole("button", { name: "हिन्दी" })
		.click();
	await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
	await page.keyboard.press("Escape");
	await expect(settings).toBeFocused();
	await expect.poll(() => requests).toEqual([prefix + "/en", prefix + "/hi"]);
	expect(
		await original.evaluate((node) => (node as HTMLAudioElement).paused),
	).toBe(true);
	await expect(audio).toHaveAttribute("data-speaking", "true");
	await nextStory(page);
	await expect.poll(() => requests.length).toBe(3);
	expect(requests[2]).toMatch(/^GET \/v1\/audio\/[^/]+\/hi$/);
	expect(requests[2]).not.toBe(prefix + "/hi");
	await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
	await expect(audio).toHaveAttribute("data-speaking", "true");
	await expect(audio).toHaveJSProperty("playbackRate", 1.25);
	const latest = await active.locator("audio").elementHandle();
	await active.locator('[href^="/read/"]').click();
	await expect(page.locator(".volume-text")).toBeVisible();
	await expect(page.locator(".hook-player")).toHaveCount(0);
	expect(
		await latest.evaluate((node) => (node as HTMLAudioElement).paused),
	).toBe(true);
	// The window also contains untranslated paragraphs preceding the card.
	await expect
		.poll(() =>
			page.locator('.volume-text p[lang="hi"]').evaluateAll((rows) =>
				rows.some((row) => {
					const area = row.parentElement!.getBoundingClientRect();
					return Array.from(row.getClientRects()).some(
						(r) =>
							r.right > area.left &&
							r.left < area.right &&
							r.top < area.bottom &&
							r.bottom > area.top,
					);
				}),
			),
		)
		.toBe(true);
	expect(requests).toHaveLength(3);
});

test("a failed automatic request can be retried, queued, and played without duplicate synthesis", async ({
	page,
}) => {
	const calls: string[] = [];
	let posts = 0;
	await page.route(endpoint, (route) => {
		const method = route.request().method();
		calls.push(method);
		if (method === "POST") {
			posts++;
			return route.fulfill({ status: posts === 1 ? 503 : 202, json: {} });
		}
		if (posts < 2) return route.fulfill({ status: 404, json: {} });
		return clip(route);
	});
	await page.goto("/");
	await expect.poll(() => calls).toEqual(["GET", "POST"]);
	await expect(page.getByRole("button", { name: "Retry audio" })).toBeVisible();
	await expect(page.locator('[data-active="true"] h1')).toBeVisible();
	await page.getByRole("button", { name: "Retry audio" }).click();
	await page.getByRole("button", { name: "Card settings" }).click();
	await expect(page.getByText("Preparing audio…")).toBeVisible();
	await page.getByRole("button", { name: "Pause" }).click();
	expect(calls).toEqual(["GET", "POST", "GET", "POST", "GET"]);
});

test("leaving a card cancels pending playback before a queued clip can arrive", async ({
	page,
}) => {
	await page.clock.install();
	const requests: string[] = [];
	await page.route(endpoint, (route) => {
		const request = route.request();
		requests.push(request.url());
		if (request.method() === "POST")
			return route.fulfill({ status: 202, json: {} });
		if (requests.length === 1) return route.fulfill({ status: 404, json: {} });
		return clip(route);
	});
	await page.goto("/");
	await expect.poll(() => requests.length).toBe(2);
	await page.getByRole("button", { name: "Card settings" }).click();
	await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
	await nextStory(page);
	await expect.poll(() => requests.length).toBe(3);
	await page.getByRole("button", { name: "Card settings" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
	await page.getByRole("button", { name: "Pause" }).click();
	await page.clock.runFor(3500);
	expect(requests[1]).toBe(requests[0]);
	expect(requests[2]).not.toBe(requests[0]);
	expect(requests).toHaveLength(3);
	await expect(page.getByRole("button", { name: "Listen" })).toBeVisible();
	await expect(page.locator("audio")).toHaveJSProperty("paused", true);
});

test("automatic misses stream once and mute stops the clip across rapid swipes and reloads", async ({
	page,
}) => {
	const calls: string[] = [];
	await page.route(endpoint, (route) => {
		const method = route.request().method();
		calls.push(method);
		return method === "GET"
			? route.fulfill({ status: 404, json: {} })
			: clip(route);
	});
	await page.clock.install();
	await page.goto("/");
	const playing = page.locator("audio[data-speaking]");
	await expect(playing).toHaveCount(1);
	expect(calls).toEqual(["GET", "POST"]);
	const old = await page.locator(".hook-player audio").elementHandle();
	await page.getByRole("button", { name: "Mute hooks", exact: true }).click();
	expect(await old.evaluate((node) => (node as HTMLAudioElement).paused)).toBe(
		true,
	);

	for (let step = 0; step < 4; step++) await nextStory(page);
	await page.clock.runFor(900);
	await page.reload();
	const unmute = page.getByRole("button", { name: "Unmute hooks" });
	await expect(unmute).toBeVisible();
	await page.clock.runFor(900);
	expect(calls).toEqual(["GET", "POST"]);
	await unmute.click();
	await expect(playing).toHaveCount(1);
	expect(calls).toEqual(["GET", "POST", "GET", "POST"]);
});
test("muting a queued hook cancels polls and does not request another language", async ({
	page,
}) => {
	const calls: string[] = [];
	await page.clock.install();
	await page.route(endpoint, (route) => {
		const method = route.request().method();
		calls.push(method);
		return route.fulfill({ status: method === "GET" ? 404 : 202, json: {} });
	});
	await page.goto("/");
	await expect.poll(() => calls).toEqual(["GET", "POST"]);
	await page.getByRole("button", { name: "Mute hooks", exact: true }).click();
	await page.getByRole("button", { name: "Card settings" }).click();
	await page.getByLabel("Card language").click();
	await page
		.getByLabel("Choose language")
		.getByRole("button", { name: "हिन्दी" })
		.click();
	await page.clock.runFor(3500);
	expect(calls).toEqual(["GET", "POST"]);
	await expect(page.locator(".hook-player audio")).toHaveCount(0);
});
test("a blocked autoplay can be started by gesture without refetching", async ({
	page,
}) => {
	let requests = 0;
	await page.route(endpoint, (route) => {
		requests++;
		return clip(route);
	});
	await page.addInitScript(() => {
		const original = HTMLMediaElement.prototype.play;
		HTMLMediaElement.prototype.play = function () {
			HTMLMediaElement.prototype.play = original;
			this.dataset.denied = "true";
			return Promise.reject(
				new DOMException("Gesture required", "NotAllowedError"),
			);
		};
	});
	await page.goto("/");
	await expect(page.locator("audio")).toHaveAttribute("data-denied", "true");
	await page.getByRole("button", { name: "Play audio" }).click();
	await expect(page.locator("audio[data-speaking]")).toHaveCount(1);
	expect(requests).toBe(1);
});

test("a blocked autoplay retries on ordinary keyboard interaction without refetching", async ({
	page,
}) => {
	let requests = 0;
	await page.route(endpoint, (route) => {
		requests++;
		return clip(route);
	});
	await page.addInitScript(() => {
		const original = HTMLMediaElement.prototype.play;
		HTMLMediaElement.prototype.play = function () {
			HTMLMediaElement.prototype.play = original;
			this.dataset.denied = "true";
			return Promise.reject(
				new DOMException("Gesture required", "NotAllowedError"),
			);
		};
	});
	await page.goto("/");
	await expect(page.locator("audio")).toHaveAttribute("data-denied", "true");
	await page.keyboard.press("a");
	await expect(page.locator("audio[data-speaking]")).toHaveCount(1);
	expect(requests).toBe(1);
});

test("hooks stay silent while hidden, then request only the card that settles", async ({
	page,
}) => {
	const requests: string[] = [];
	await page.route(endpoint, (route) => {
		requests.push(new URL(route.request().url()).pathname);
		return clip(route);
	});
	await page.clock.install();
	await page.addInitScript(() => {
		Object.defineProperty(document, "hidden", {
			value: true,
			configurable: true,
		});
	});
	await page.goto("/");
	const next = page.getByLabel("Next story");
	const active = page.locator('[data-active="true"]');
	await expect(active.locator(".hook-player")).toBeVisible();
	await page.clock.runFor(600);
	expect(requests).toEqual([]);
	await page.evaluate(() => {
		Reflect.deleteProperty(document, "hidden");
		document.dispatchEvent(new Event("visibilitychange"));
	});
	const original = await active.locator("h1").textContent();
	await next.evaluate((node) => (node as HTMLButtonElement).click());
	await expect(active.locator("h1")).not.toHaveText(original!);
	await expect(active.locator("audio[data-speaking]")).toHaveCount(1);
	const id = (await active.locator('[href^="/read/"]').getAttribute("href"))
		?.split("/")
		.at(-1);
	expect(requests).toEqual(["/v1/audio/" + id + "/en"]);
	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", {
			value: true,
			configurable: true,
		});
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect(page.locator(".hook-player audio")).toHaveJSProperty(
		"paused",
		true,
	);
});
test("mute cuts off an in-flight POST even if audio eventually returns", async ({
	page,
}) => {
	const release = Promise.withResolvers<void>();
	const sent = Promise.withResolvers<void>();
	await page.route(endpoint, async (route) => {
		if (route.request().method() === "GET")
			return route.fulfill({ status: 404, json: {} });
		sent.resolve();
		await release.promise;
		return clip(route);
	});
	await page.goto("/");
	await sent.promise;
	const pending = await page.locator(".hook-player audio").elementHandle();
	await page.getByRole("button", { name: "Mute hooks", exact: true }).click();
	release.resolve();
	await expect(page.locator(".hook-player audio")).toHaveCount(0);
	expect(
		await pending.evaluate((node) => (node as HTMLAudioElement).paused),
	).toBe(true);
	expect(await pending.evaluate((node) => (node as HTMLAudioElement).src)).toBe(
		"",
	);
});
