import { test, expect } from "@playwright/test";

test("book likes are shared across Greene stories without sharing bookmarks", async ({
	page,
}) => {
	await page.goto("/#/discover/capone");
	const like = page.getByRole("button", { name: "Like book" });
	const save = page.getByRole("button", { name: "Save idea" });
	await like.click();
	await save.click();
	await page.getByRole("link", { name: "Follow the money" }).click();
	await expect(page.getByText("Capone gave him $5,000.")).toBeVisible();
	await expect(page.getByText(/Source text unavailable/)).toBeVisible();
	await page.goBack();
	await page.getByLabel("Next story").click();
	await expect(
		page.getByRole("link", { name: "Meet the passengers" }),
	).toBeVisible();
	await page.getByLabel("Next story").click();
	await expect(like).toHaveAttribute("aria-pressed", "true");
	await expect(save).toHaveAttribute("aria-pressed", "false");
	await like.click();
	await expect(like).toHaveAttribute("aria-pressed", "false");
	await page.getByRole("link", { name: "Watch the trick" }).click();
	await expect(page.getByText("The critic moved.")).toBeVisible();
	await page.goBack();
	await page.getByLabel("Next story").click();
	await page.getByRole("link", { name: "Step inside the party" }).click();
	await expect(page.getByText(/Fouquet meant/)).toBeVisible();
});

test("quote is located in its chapter", async ({ page }) => {
	await page.goto("/#/discover/bell");
	const quote = await page.getByRole("heading").innerText();
	await page.getByRole("link", { name: "Open the ledger" }).click();
	await expect(page.locator("mark")).toHaveText(quote);
	await expect(page.locator("section p")).toHaveCount(5);
});

test("wheel paging silences the old card, and Back restores the active action", async ({
	page,
}) => {
	await page.goto("/");
	await page.getByRole("button", { name: "Listen" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
	const player = await page.locator("audio").elementHandle();
	await page.locator(".rail").hover();
	await page.mouse.wheel(0, 720);
	await expect(page).toHaveURL(/discover\/tide$/);
	expect(
		await player?.evaluate((el) => el instanceof HTMLAudioElement && el.paused),
	).toBe(true);
	await expect(page.locator("audio")).toHaveCount(1);
	await expect(page.locator("audio")).toHaveJSProperty("paused", true);
	await expect(page.locator("audio")).not.toHaveAttribute("src", "/crow.wav");
	await page.keyboard.press("ArrowRight");
	await expect(page).toHaveURL(/read\/tide$/);
	await page.goBack();
	await expect(
		page.getByRole("link", { name: "Follow the tide" }),
	).toBeFocused();
});

test("prepared stories survive a failed page and an unavailable illustration", async ({
	page,
}) => {
	await page.route("**/fixtures/next.json", (route) => route.abort(), {
		times: 1,
	});
	await page.route("**/bell.svg", (route) => route.abort());
	await page.goto("/#/discover/bell");
	await expect(page.getByRole("button", { name: "Retry feed" })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Retry artwork" }),
	).toBeVisible();
	await page.unroute("**/bell.svg");
	await page.getByRole("button", { name: "Retry artwork" }).click();
	await expect(page.getByRole("button", { name: "Retry artwork" })).toHaveCount(
		0,
	);
	await page.getByLabel("Next story").click();
	await expect(page.getByLabel("Next story")).toBeDisabled();
	await page.getByRole("button", { name: "Retry feed" }).click();
	await expect(page.getByLabel("Next story")).toBeEnabled();
	await page.getByLabel("Next story").click();
	await expect(
		page.getByRole("link", { name: "Meet the passengers" }),
	).toBeVisible();
});

test("vertical swipes snap once without expanding, then swipe right opens offline", async ({
	page,
}, info) => {
	await page.goto("/");
	await expect(page.getByRole("heading")).toBeVisible();
	const cdp = await page.context().newCDPSession(page);
	async function swipe(x: number, y: number, dx: number, dy: number) {
		if (info.project.name === "phone") {
			await cdp.send("Input.dispatchTouchEvent", {
				type: "touchStart",
				touchPoints: [{ x, y }],
			});
			for (let i = 1; i <= 10; i++)
				await cdp.send("Input.dispatchTouchEvent", {
					type: "touchMove",
					touchPoints: [{ x: x + (dx * i) / 10, y: y + (dy * i) / 10 }],
				});
			await cdp.send("Input.dispatchTouchEvent", {
				type: "touchEnd",
				touchPoints: [],
			});
		} else {
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x + dx, y + dy, { steps: 10 });
			await page.mouse.up();
		}
	}
	const x = info.project.name === "phone" ? 120 : 370;
	await swipe(x, 210, 19, 4);
	await expect(page).toHaveURL(/\/$/);
	for (const id of ["tide", "bell", "capone", "station", "david", "party"]) {
		await swipe(x, 590, 45, -450);
		await expect(page).toHaveURL(new RegExp("discover/" + id + "$"));
		await expect(page.getByRole("heading")).toHaveCount(1);
		expect(await page.locator(".card").count()).toBeLessThanOrEqual(3);
	}
	await expect(page.getByLabel("Next story")).toBeDisabled();
	await page.context().setOffline(true);
	await swipe(x, 210, 150, 6);
	await expect(page).toHaveURL(/read\/party$/);
	await expect(page.getByText(/Fouquet meant/)).toBeVisible();
});

test("discovery walkthrough", async ({ page }, info) => {
	await page.goto("/");
	await page.getByRole("button", { name: "Listen" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
	await page.getByRole("button", { name: "Like book" }).click();
	await page.getByRole("button", { name: "Save idea" }).click();
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({ path: info.outputPath("active.png") });
	await page.locator(".rail").hover();
	await page.mouse.wheel(0, 680);
	await expect(page).toHaveURL(/discover\/tide$/);
	await expect(page.locator("audio")).toHaveCount(1);
	await expect(page.locator("audio")).toHaveJSProperty("paused", true);
	await expect(page.locator("audio")).not.toHaveAttribute("src", "/crow.wav");
	await page.locator(".rail").hover();
	await page.mouse.wheel(0, 680);
	await expect(page).toHaveURL(/discover\/bell$/);
	await page.screenshot({ path: info.outputPath("quote.png") });
	await page.getByRole("link", { name: "Open the ledger" }).click();
	await expect(page.locator("mark")).toBeVisible();
	await page.goBack();
	await page.getByLabel("Next story").click();
	await page.getByRole("link", { name: "Follow the money" }).click();
	await expect(page.getByText("Capone gave him $5,000.")).toBeVisible();
});
test("a delayed page leaves its predecessor usable", async ({ page }) => {
	const gate = Promise.withResolvers<void>();
	await page.route("**/fixtures/next.json", async (route) => {
		await gate.promise;
		await route.continue();
	});
	await page.goto("/#/discover/capone", { waitUntil: "domcontentloaded" });
	try {
		await expect(page.getByText(/Loading…/)).toBeVisible();
		await expect(page.getByLabel("Next story")).toBeDisabled();
		await page.getByRole("button", { name: "Save idea" }).click();
		await expect(
			page.getByRole("button", { name: "Save idea" }),
		).toHaveAttribute("aria-pressed", "true");
	} finally {
		gate.resolve();
	}
	await expect(page.getByLabel("Next story")).toBeEnabled();
	await expect(
		page.getByRole("link", { name: "Follow the money" }),
	).toBeVisible();
});
