import { fileURLToPath } from "node:url";
import { expect, test, type Route } from "@playwright/test";

const idea = "pride-and-prejudice-v1-1";
const endpoint = /\/v1\/audio\/[^/]+\/en\?part=book(?:&|$)/;
const path = fileURLToPath(
	new URL("../public/audio/david-en-hook.mp3", import.meta.url),
);
function recording(
	route: Route,
	block: number,
	another: boolean,
	text = "Test narration",
) {
	return route.fulfill({
		path,
		status: 200,
		contentType: "audio/mpeg",
		headers: {
			"X-Speech-Text": encodeURIComponent(text),
			"X-Block": String(block),
			"X-Segment": "0",
			...(another
				? { "X-Next-Block": String(block + 1), "X-Next-Segment": "0" }
				: {}),
		},
	});
}
test.beforeEach(async ({ page }) => {
	const preloaded: string[] = [];
	await page.route(endpoint, (route) => {
		preloaded.push(route.request().url());
		return route.abort();
	});
	await page.goto("/idea/" + idea);
	await expect(
		page.getByRole("button", { name: "Listen from here" }),
	).toBeVisible();
	expect(preloaded).toEqual([]);
	await page.unroute(endpoint);
});
test("the audiobook waits for intent, queues one successor and resumes at its own anchor", async ({
	page,
}) => {
	const requests: string[] = [];
	await page.route(endpoint, (route) => {
		const req = route.request();
		const params = new URL(req.url()).searchParams;
		requests.push(req.method() + " " + params);
		return recording(route, Number(params.get("block")), true);
	});
	const audio = page.getByRole("group", { name: "AI audiobook in English" });
	const button = (name: string) =>
		audio.getByRole("button", { name, exact: true });
	const seek = audio.getByLabel("Seek audio segment");
	await button("From beginning").click();
	await button("Pause").click();
	await expect(button("Resume")).toBeVisible();
	expect(requests).toEqual(["POST part=book&block=0&segment=0"]);
	await audio.getByLabel("Audiobook speed").selectOption("1.5");
	await expect(seek).toBeEnabled();
	await seek.press("Home");
	await button("Resume").click();
	await expect.poll(() => requests.length).toBe(2);
	await button("Pause").click();
	await expect(button("Resume")).toBeVisible();
	expect(requests[1]).toBe("POST part=book&block=1&segment=0");
	await button("Resume").click();
	await expect(audio.getByRole("status")).toContainText("¶ 2", {
		timeout: 10000,
	});
	await expect(audio.getByLabel("Audiobook speed")).toHaveValue("1.5");
	await button("Stop audiobook").click();
	await expect(button("Resume ¶ 2")).toBeVisible();
	await page.reload();
	await button("Resume ¶ 2").click();
	await expect(button("Pause")).toBeVisible();
	expect(requests.at(-1)).toEqual("POST part=book&block=1&segment=0");
	await page.getByRole("link", { name: "Read the passage" }).click();
	await expect(button("Listen from here")).toBeVisible();
	await button("Listen from here").click();
	await expect(button("Pause")).toBeVisible();
	expect(requests.at(-1)).toEqual("POST part=book");
	await expect(audio).toBeInViewport();
	await button("Stop audiobook").click();
});
test("cancel detaches a late response and a failed clip requires an explicit retry", async ({
	page,
}) => {
	let calls = 0;
	let done!: () => void;
	const wait = new Promise<void>((resolve) => {
		done = resolve;
	});
	await page.route(endpoint, async (route) => {
		calls++;
		if (calls === 1) await wait;
		else if (calls === 2) return route.fulfill({ status: 503 });
		await recording(route, 0, false);
	});
	const listen = page.getByRole("button", { name: "Listen from here" });
	await listen.click();
	await expect.poll(() => calls).toBe(1);
	await page.getByRole("button", { name: "Cancel audio" }).click();
	done();
	await listen.click();
	await expect(page.getByText("Audio unavailable")).toBeVisible();
	await expect(page.locator("[data-paragraph]").first()).toBeVisible();
	await page.getByRole("button", { name: "Retry audio" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
	await page.getByLabel("Audiobook speed").selectOption("2");
	await expect(page.getByText("End of audiobook")).toBeVisible({
		timeout: 10000,
	});
	expect(calls).toBe(3);
});
test("leaving the reader immediately retires the current audio and pending lookahead", async ({
	page,
}) => {
	const calls: string[] = [];
	const source = page.locator("[data-source-block]").first();
	const block = Number(await source.getAttribute("data-source-block"));
	const text = await source.innerText();
	let finish!: () => void;
	const pending = new Promise<void>((resolve) => {
		finish = resolve;
	});
	await page.route(endpoint, async (route) => {
		calls.push(route.request().url());
		if (calls.length === 1) return recording(route, block, true, text);
		await pending;
		return recording(route, block + 1, true);
	});
	await page.evaluate(() => {
		const Original = window.Audio;
		Object.defineProperty(window, "Audio", {
			value: class extends Original {
				constructor() {
					super();
					this.addEventListener(
						"playing",
						() => (document.documentElement.dataset.bookSound = "playing"),
					);
					this.addEventListener(
						"pause",
						() => (document.documentElement.dataset.bookSound = "stopped"),
					);
					this.addEventListener(
						"emptied",
						() => (document.documentElement.dataset.bookSound = "stopped"),
					);
				}
			},
		});
	});
	try {
		await page.getByRole("button", { name: "Listen from here" }).click();
		await expect(source.locator("mark.spoken")).toHaveText(/^\S+$/u);
		await expect(source).toHaveText(text);
		await expect(page.locator("html")).toHaveAttribute(
			"data-book-sound",
			"playing",
		);
		await page.getByLabel("Audiobook speed").selectOption("2");
		await expect.poll(() => calls.length).toBe(2);
		await page.getByRole("link", { name: "Read the passage" }).click();
		await expect(
			page.getByRole("button", { name: "Listen from here" }),
		).toBeVisible();
		await expect(page.locator("html")).toHaveAttribute(
			"data-book-sound",
			"stopped",
		);
	} finally {
		finish();
	}
	await expect(page.locator("mark.spoken")).toHaveCount(0);
	expect(calls).toHaveLength(2);
});

test("the exact spoken span advances within a paragraph and clears on stop", async ({
	page,
}) => {
	const line = page.locator("[data-source-block]").first();
	const block = await line.getAttribute("data-source-block");
	const original = await line.innerText();
	const split = original.indexOf(" ", 10);
	expect(split).toBeGreaterThan(0);
	const head = original.slice(0, split);
	const tail = original.slice(split + 1);
	await page.route(endpoint, (route) => {
		const second =
			new URL(route.request().url()).searchParams.get("segment") === "1";
		return route.fulfill({
			path,
			status: 200,
			contentType: "audio/mpeg",
			headers: {
				"X-Block": block!,
				"X-Segment": second ? "1" : "0",
				"X-Speech-Text": encodeURIComponent(second ? tail : head),
				"X-Speech-Offset": second ? String(split + 1) : "0",
				...(second ? {} : { "X-Next-Block": block!, "X-Next-Segment": "1" }),
			},
		});
	});
	await page.getByRole("button", { name: "Listen from here" }).click();
	const highlight = line.locator("mark.spoken");
	await expect(highlight).toHaveText(/^\S+$/u);
	await expect(page.locator(".spoken-caption")).toHaveText(head);
	await expect(line).toHaveText(original);
	await page.getByLabel("Audiobook speed").selectOption("2");
	await expect(page.locator(".spoken-caption")).toHaveText(tail);
	await expect(highlight).toHaveText(/^\S+$/u);
	await page.getByRole("button", { name: "Stop audiobook" }).click();
	await expect(highlight).toHaveCount(0);
	await expect(line).toHaveText(original);
});

test("full-book playback follows the spoken text across sections and clears it on stop", async ({
	page,
}) => {
	await page.goto("/volume/" + idea + "/24");
	await expect(page.locator('[data-volume="24"]')).toBeVisible();
	await page.route(endpoint, (route) =>
		recording(
			route,
			Number(new URL(route.request().url()).searchParams.get("block")),
			false,
			"It is a truth universally acknowledged",
		),
	);
	await page
		.getByRole("button", { name: /Listen from here|Start listening/ })
		.click();
	await page.getByRole("button", { name: "From beginning" }).click();
	const mark = page.locator('[data-volume="0"] mark.spoken');
	await expect(mark).toBeInViewport();
	await page.getByRole("button", { name: "Pause", exact: true }).click();
	await expect(mark).toHaveText(/^\S+$/u);
	const pausedWord = await mark.innerText();
	await page.getByLabel("Audiobook speed").selectOption("2");
	await expect(mark).toHaveText(pausedWord);
	await page.getByRole("button", { name: "Resume", exact: true }).click();
	await expect(mark).not.toHaveText(pausedWord);
	await expect(mark).toHaveText(/^\S+$/u);
	await expect(page.locator('[data-volume="0"]')).toContainText(
		"It is a truth universally acknowledged",
	);
	await expect(page.locator(".volume-text mark.spoken")).toHaveCount(1);
	await page.getByRole("button", { name: "Stop audiobook" }).click();
	await expect(mark).toHaveCount(0);
});

test("reader controls skip across clips and Library resumes at the paused time", async ({
	page,
}) => {
	await page.goto("/volume/" + idea + "/0");
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const requests: number[] = [];
	await page.route(endpoint, (route) => {
		const block = Number(
			new URL(route.request().url()).searchParams.get("block"),
		);
		requests.push(block);
		return recording(
			route,
			block,
			true,
			"It is a truth universally acknowledged",
		);
	});
	await button(
		page.viewportSize()!.width <= 600 ? "Start listening" : "Listen from here",
	).click();
	await button("Pause").click();
	await expect(button("Resume")).toBeVisible();
	const firstMark = page.locator('[data-volume="0"] mark.spoken');
	await expect(firstMark).toBeInViewport();
	await page.getByLabel("Audiobook speed").selectOption("1.5");
	await page.getByLabel("Sleep timer").selectOption("15");
	await button("Forward 15 seconds").click();
	await expect(button("Resume")).toBeVisible();
	expect(requests.at(-1)).toBeGreaterThan(0);
	await button("Back 15 seconds").click();
	await expect(button("Resume")).toBeVisible();
	await expect(firstMark).toBeInViewport();
	await expect(page.getByLabel("Sleep timer")).toHaveValue("15");
	await expect(page.getByLabel("Audiobook speed")).toHaveValue("1.5");
	const seek = page.getByLabel("Seek within chapter");
	await expect(seek).toBeEnabled();
	expect(Number(await seek.getAttribute("max"))).toBeGreaterThan(60);
	const player = page.getByRole("region", { name: "Audiobook controls" });
	const text = await page.locator(".volume-text").boundingBox();
	const box = (await player.boundingBox())!;
	const grip = button("Move audiobook player");
	const handle = (await grip.boundingBox())!;
	await page.mouse.move(handle.x + 12, handle.y + 12);
	await page.mouse.down();
	await page.mouse.move(handle.x + 12, handle.y - 188, { steps: 8 });
	await page.mouse.up();
	const moved = (await player.boundingBox())!;
	expect(moved.y).toBeCloseTo(box.y - 200, 0);
	await page.keyboard.press("Escape");
	await expect(player).toBeVisible();
	await page.locator(".volume-text").click({ position: { x: 150, y: 100 } });
	await expect(player).toBeVisible();
	await button("Collapse audiobook").click();
	await expect(page.locator(".audio-popover")).toBeHidden();
	const compact = button("Resume");
	await expect(compact).toBeVisible();
	expect(await page.locator(".volume-text").boundingBox()).toEqual(text);
	await compact.click();
	await player.getByRole("button", { name: "Pause", exact: true }).click();
	await grip.hover();
	expect((await player.boundingBox())!.y).toBeCloseTo(moved.y, 0);
	await expect(page.getByLabel("Sleep timer")).toHaveValue("15");
	await seek.press("Home");
	for (let i = 0; i < 16; i++) await seek.press("ArrowRight");
	const paused = Number(await seek.inputValue());
	expect(paused).toBeGreaterThan(1);
	await button("Collapse audiobook").click();
	await expect(player).toBeHidden();
	await page.goto("/library");
	await page
		.locator(".current-book")
		.getByRole("link", { name: "Listen" })
		.first()
		.click();
	await expect(firstMark).toBeInViewport();
	await button("Audiobook controls").click();
	await button("Pause").click();
	await expect(button("Resume")).toBeVisible();
	expect(Number(await seek.inputValue())).toBeGreaterThanOrEqual(paused);
	await button("Stop audiobook").click();
	await expect(firstMark).toHaveCount(0);
});

test("manual reading after pausing becomes the shared bookmark", async ({
	page,
}) => {
	await page.goto("/volume/" + idea + "/0");
	await page.route(endpoint, (route) =>
		recording(route, 0, true, "It is a truth universally acknowledged"),
	);
	await page
		.getByRole("button", { name: /Listen from here|Start listening/ })
		.click();
	await page.getByRole("button", { name: "Pause", exact: true }).click();
	await expect(
		page.getByRole("button", { name: "Resume", exact: true }),
	).toBeVisible();
	await page.getByRole("button", { name: "Next page" }).click();
	await expect(
		page.getByRole("button", { name: "Return to narration" }),
	).toBeVisible();
	await page.goto("/library");
	await expect(page.getByRole("link", { name: "Resume book" })).toHaveAttribute(
		"href",
		/\/[1-9]\d*\?resume$/,
	);
});

test("chapter slider seeks across paragraphs without playing while paused", async ({
	page,
}) => {
	await page.goto("/volume/" + idea + "/0");
	const requests: number[] = [];
	await page.route(endpoint, (route) => {
		const params = new URL(route.request().url()).searchParams;
		const block = Number(params.get("block"));
		requests.push(block);
		return route.fulfill({
			path,
			status: 200,
			contentType: "audio/mpeg",
			headers: {
				"X-Speech-Text": "Test",
				"X-Block": String(block),
				"X-Segment": params.get("segment") ?? "0",
			},
		});
	});
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	await button(
		page.viewportSize()!.width <= 600 ? "Start listening" : "Listen from here",
	).click();
	await button("Pause").click();
	const seek = page.getByLabel("Seek within chapter");
	await expect(seek).toBeEnabled();
	const total = Number(await seek.getAttribute("max"));
	const bounds = (await seek.boundingBox())!;
	await seek.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
	await expect.poll(() => requests.at(-1)).toBeGreaterThan(0);
	await expect(button("Resume")).toBeVisible();
	await expect(seek).toBeEnabled();
	expect(Number(await seek.inputValue()) / total).toBeCloseTo(0.5, 1);
	const count = requests.length;
	await page.mouse.move(
		bounds.x + bounds.width / 2,
		bounds.y + bounds.height / 2,
	);
	await page.mouse.down();
	await page.mouse.move(
		bounds.x + bounds.width * 0.75,
		bounds.y + bounds.height / 2,
		{ steps: 8 },
	);
	expect(requests).toHaveLength(count);
	await page.mouse.up();
	await expect.poll(() => requests.length).toBe(count + 1);
	await expect(button("Resume")).toBeVisible();
	expect(Number(await seek.inputValue()) / total).toBeCloseTo(0.75, 1);
	await seek.press("Home");
	await expect.poll(() => requests.at(-1)).toBe(0);
	await expect(button("Resume")).toBeVisible();
	await expect(seek).toHaveValue("0");
});
test("phone listening button follows scroll direction with both bars", async ({
	page,
	browserName,
}) => {
	test.skip(page.viewportSize()!.width > 600);
	await page.goto("/volume/" + idea + "/0");
	await page.route(endpoint, (route) =>
		recording(route, 0, true, "It is a truth universally acknowledged"),
	);
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const start = button("Start listening");
	await expect(start).toBeVisible();
	expect((await start.boundingBox())!.y).toBeGreaterThan(
		page.viewportSize()!.height * 0.75,
	);
	await expect(page.locator(".audio-launcher")).toHaveCount(0);
	const readingArea = page.locator(".volume-text");
	const lines = (await readingArea.boundingBox())!;
	const launcher = (await start.boundingBox())!;
	expect(lines.y + lines.height).toBeGreaterThan(launcher.y + launcher.height);
	if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) {
		const portrait = page.viewportSize()!;
		await page.setViewportSize({
			width: portrait.height,
			height: portrait.width,
		});
		await expect(start).toBeVisible();
		expect((await start.boundingBox())!.y).toBeGreaterThan(portrait.width / 2);
		await page.setViewportSize(portrait);
	}
	await start.click();
	await expect(start).toBeHidden();
	await expect(button("Pause")).toBeVisible();
	await button("Collapse audiobook").click();
	const dock = page.locator(".audio-dock");
	await expect(
		dock.getByRole("button", { name: "Pause", exact: true }),
	).toBeVisible();
	await expect(button("Start listening")).toHaveCount(0);
	await dock.getByRole("button", { name: "Pause", exact: true }).click();
	await expect(
		dock.getByRole("button", { name: "Resume", exact: true }),
	).toBeVisible();
	const title = page.locator(".volume-name");
	const footer = page.locator(".volume-footer");
	await expect(dock).toBeVisible();
	await expect(page.locator(".audio-popover")).toBeHidden();
	const box = (await dock.boundingBox())!;
	expect(box.x + box.width / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0);
	expect(box.y).toBeGreaterThan(page.viewportSize()!.height * 0.75);
	await page.mouse.move(160, 360);
	// Playwright cannot send native wheel input to mobile WebKit.
	const wheel = (deltaY: number) =>
		browserName === "webkit"
			? readingArea.dispatchEvent("wheel", { deltaY })
			: page.mouse.wheel(0, deltaY);
	await wheel(350);
	for (const control of [dock, title, footer])
		await expect(control).toBeHidden();
	await wheel(-180);
	for (const control of [dock, title, footer])
		await expect(control).toBeVisible();
	await expect(button("Return to narration")).toBeHidden();
	await button("Audiobook controls").click();
	await expect(
		page.getByRole("region", { name: "Audiobook controls" }),
	).toBeVisible();
	await expect(button("Resume")).toBeVisible();
	await button("Resume").click();
	await expect(button("Pause")).toBeVisible();
});

test("reader explains local narration limits and keeps retry available", async ({
	page,
}) => {
	let requests = 0;
	await page.route(endpoint, (route) => {
		requests++;
		return route.fulfill(
			requests === 1
				? { status: 503, json: { error: "generation_disabled" } }
				: { status: 429, json: { error: "budget_exhausted" } },
		);
	});
	await page.getByRole("button", { name: "Listen from here" }).click();
	await expect(page.getByText("Only saved audio is available")).toBeVisible();
	await page.getByRole("button", { name: "Retry audio" }).click();
	await expect(page.getByText("Narration budget reached")).toBeVisible();
	expect(requests).toBe(2);
});
