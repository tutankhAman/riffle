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

test("only the current hook preloads and playback language stays independent of text", async ({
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
	await expect(listen).toBeVisible();
	const href = await active.locator('[href^="#/read/"]').getAttribute("href");
	const prefix = "GET /v1/audio/" + href?.split("/").at(-1);
	await expect.poll(() => requests).toEqual([prefix + "/en"]);
	await active.getByRole("button", { name: "Switch text language" }).click();
	await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
	const language = active.getByLabel("Narration language");
	await expect(language).toHaveValue("en");
	await listen.click();
	await pause.click();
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
	await expect(listen).toBeVisible();
	await listen.click();
	await expect(pause).toBeVisible();
	await page.getByRole("button", { name: "Next story" }).click();
	await expect.poll(() => requests.length).toBe(3);
	expect(requests[2]).toMatch(/^GET \/v1\/audio\/[^/]+\/hi$/);
	expect(requests[2]).not.toBe(prefix + "/hi");
	await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
	await expect(listen).toBeVisible();
	await active.locator('[href^="#/read/"]').click();
	await expect(page.locator(".prepared-answer")).toBeVisible();
	await expect(page.locator("audio")).toHaveCount(0);
	expect(requests).toHaveLength(3);
});

test("a failed explicit request can be retried, queued, and played without duplicate synthesis", async ({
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
	await expect.poll(() => calls).toEqual(["GET"]);
	await page.getByRole("button", { name: "Listen" }).click();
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
	await page.getByRole("button", { name: "Listen" }).click();
	await expect.poll(() => requests.length).toBe(2);
	await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
	await page.getByRole("button", { name: "Next story" }).click();
	await expect.poll(() => requests.length).toBe(3);
	await page.clock.runFor(3500);
	expect(requests[1]).toBe(requests[0]);
	expect(requests[2]).not.toBe(requests[0]);
	expect(requests).toHaveLength(3);
	await expect(page.getByRole("button", { name: "Listen" })).toBeVisible();
	await expect(page.locator("audio")).toHaveJSProperty("paused", true);
});
