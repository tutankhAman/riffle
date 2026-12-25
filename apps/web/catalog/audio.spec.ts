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

test("only the settled hook autoplays and playback language stays independent of text", async ({
	page,
}) => {
	const requests: string[] = [];
	await page.route(endpoint, (route) => {
		const request = route.request();
		requests.push(request.method() + " " + new URL(request.url()).pathname);
		return clip(route);
	});
	await page.goto("/");
	const active = page.locator('[data-active="true"]');
	const listen = active.getByRole("button", { name: "Listen" });
	const pause = active.getByRole("button", { name: "Pause" });
	await expect(pause).toBeVisible();
	const hook = active.locator(".spoken-hook");
	await expect(hook).toHaveCSS("background-color", "rgb(255, 227, 172)");
	const href = await active.locator('[href^="#/read/"]').getAttribute("href");
	const prefix = "GET /v1/audio/" + href?.split("/").at(-1);
	await expect.poll(() => requests).toEqual([prefix + "/en"]);
	await active.getByRole("button", { name: "Switch text language" }).click();
	await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
	const language = active.getByLabel("Narration language");
	await expect(language).toHaveValue("en");
	await pause.click();
	await expect(hook).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
	await active.getByLabel("Playback speed").selectOption("1.25");
	await active.getByLabel("Seek narration").press("Home");
	const original = await active.locator("audio").elementHandle();
	await listen.click();
	await expect(pause).toBeVisible();
	await language.selectOption("hi");
	await expect.poll(() => requests).toEqual([prefix + "/en", prefix + "/hi"]);
	expect(
		await original.evaluate((node) => (node as HTMLAudioElement).paused),
	).toBe(true);
	await expect(pause).toBeVisible();
	await page.getByRole("button", { name: "Next story" }).click();
	await expect.poll(() => requests.length).toBe(3);
	expect(requests[2]).toMatch(/^GET \/v1\/audio\/[^/]+\/hi$/);
	expect(requests[2]).not.toBe(prefix + "/hi");
	await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
	await expect(pause).toBeVisible();
	const latest = await active.locator("audio").elementHandle();
	await active.locator('[href^="#/read/"]').click();
	await expect(page.locator(".prepared-answer")).toBeVisible();
	await expect(page.locator(".hook-player")).toHaveCount(0);
	expect(
		await latest.evaluate((node) => (node as HTMLAudioElement).paused),
	).toBe(true);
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
	await expect(
		page.getByText("Audio unavailable", { exact: true }),
	).toBeVisible();
	await expect(page.locator('[data-active="true"] h1')).toBeVisible();
	await page.getByRole("button", { name: "Retry audio" }).click();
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
	await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
	await page.getByRole("button", { name: "Next story" }).click();
	await expect.poll(() => requests.length).toBe(3);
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
	const pause = page.getByRole("button", { name: "Pause", exact: true });
	await expect(pause).toBeVisible();
	expect(calls).toEqual(["GET", "POST"]);
	const old = await page.locator(".hook-player audio").elementHandle();
	await page.getByRole("button", { name: "Mute hooks", exact: true }).click();
	expect(await old.evaluate((node) => (node as HTMLAudioElement).paused)).toBe(
		true,
	);
	const next = page.getByRole("button", { name: "Next story" });
	for (let step = 0; step < 4; step++) await next.click();
	await page.clock.runFor(900);
	await page.reload();
	const unmute = page.getByRole("button", { name: "Unmute hooks" });
	await expect(unmute).toBeVisible();
	await page.clock.runFor(900);
	expect(calls).toEqual(["GET", "POST"]);
	await unmute.click();
	await expect(pause).toBeVisible();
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
	await page.getByLabel("Narration language").selectOption("hi");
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
	await page.getByRole("button", { name: "Listen", exact: true }).click();
	await expect(
		page.getByRole("button", { name: "Pause", exact: true }),
	).toBeVisible();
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
	const next = page.getByRole("button", { name: "Next story" });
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
	await expect(active.getByRole("button", { name: "Pause" })).toBeVisible();
	const id = (await active.locator('[href^="#/read/"]').getAttribute("href"))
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
