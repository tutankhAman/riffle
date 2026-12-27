import { expect, test } from "@playwright/test";

test.use({ hasTouch: true });
test("the first response, catalog wait and feed wait share a branded loader", async ({
	page,
}, info) => {
	let releaseDirectory!: () => void;
	const directory = new Promise<void>((resolve) => {
		releaseDirectory = resolve;
	});
	let releaseFeed!: () => void;
	const feed = new Promise<void>((resolve) => {
		releaseFeed = resolve;
	});
	await page.clock.install();
	await page.route("**/v1/directory", async (route) => {
		await directory;
		await route.continue();
	});
	await page.route("**/v1/feed", async (route) => {
		await feed;
		await route.continue();
	});
	const response = await page.goto("/");
	expect(await response?.text()).toContain('aria-label="Opening Riffle"');
	const loader = page.getByRole("status", { name: "Opening Riffle" });
	await expect(loader).toBeInViewport();
	await expect(loader.locator(".opening-mark")).toHaveText("Riffle");
	const line = loader.locator(".opening-line p");
	await expect(line).toHaveText(/\S/);
	const before = await line.innerText();
	if (process.env.RIFFLE_RECORD)
		await page.screenshot({ path: info.outputPath("launch.png") });
	await page.clock.runFor(6100);
	await expect(line).not.toHaveText(before);
	const waiting = page.waitForRequest("**/v1/feed");
	releaseDirectory();
	await waiting;
	await expect(loader).toBeInViewport();
	releaseFeed();
	await expect(page.locator('[data-active="true"] h1')).toBeInViewport();
	await expect(loader).toHaveCount(0);
});

test("phone wordmark follows scrolling in the feed and Stats without covering navigation", async ({
	page,
}, info) => {
	test.skip(info.project.name !== "phone", "Phone header");
	await page.goto("/#/discover/pride-and-prejudice-v1-1");
	const brand = page.locator(".mobile-brand");
	const active = page.locator('.slide[data-active="true"]');
	await expect(brand.getByRole("link", { name: "Riffle" })).toBeInViewport();
	await expect(active.locator(".continue")).toBeInViewport({ ratio: 1 });
	await page.evaluate(() => document.fonts.ready);
	if (process.env.RIFFLE_RECORD)
		await page.screenshot({ path: info.outputPath("brand.png") });
	const href = await active.locator("a.primary").getAttribute("href");
	await page.locator(".rail").hover();
	await page.mouse.wheel(0, 670);
	await expect(brand).toBeHidden();
	await expect(active.locator("a.primary")).not.toHaveAttribute("href", href!);
	await expect(active.locator(".continue")).toBeInViewport({ ratio: 1 });
	await page.mouse.wheel(0, -670);
	await expect(brand).toBeInViewport({ ratio: 1 });
	await expect(active.locator("a.primary")).toHaveAttribute("href", href!);
	await page.goto("/#/stats");
	await expect(brand).toBeInViewport();
	await page.evaluate(() => window.scrollBy(0, 300));
	await expect(brand).toBeHidden();
	await page.evaluate(() => window.scrollBy(0, -80));
	await expect(brand).toBeInViewport({ ratio: 1 });
	await page.goto("/#/read/pride-and-prejudice-v1-1");
	await expect(page.locator(".volume-text")).toBeVisible();
	await expect(brand).toHaveCount(0);
});
