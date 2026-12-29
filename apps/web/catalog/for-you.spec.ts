import { test, expect } from "@playwright/test";
import { withReader } from "./reader-session";

test("For you is reachable from main navigation and new readers can start a book", async ({
	page,
}, info) => {
	await page.goto("/stats");
	await page.getByRole("link", { name: "For you", exact: true }).click();
	await expect(page).toHaveTitle("For you · Riffle");
	await expect(page.locator(".fy-days button")).toHaveCount(7);
	await page.getByText("Indus Cowork", { exact: true }).click();
	await expect(page.getByText(/on your device/)).toBeVisible();
	await page.getByText("Indus Cowork", { exact: true }).click();
	await page.locator(".fy-days button").first().click();
	await expect(page.locator(".fy-days button").first()).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.locator(".fy-days [aria-current=date]").click();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
	await page.screenshot({ path: info.outputPath("new.png"), fullPage: true });
	await page.setViewportSize({ width: 320, height: 580 });
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
		.toBe(320);
	await page.getByRole("link", { name: "Start reading", exact: true }).click();
	await expect(page.locator(".volume")).toBeVisible();
});

test("For you resumes real progress, offers a connection and opens delayed recall", async ({
	page,
}, info) => {
	await page.clock.install({ time: new Date(2026, 11, 23, 12) });
	await page.goto("/read/pride-and-prejudice-v1-1");
	await expect(page.locator('[data-volume="0"]')).toBeInViewport();
	await page.clock.runFor(9600);
	await page.goto("/for-you");
	const pick = page.locator(".fy-pick");
	await expect(pick).toContainText("Pride and Prejudice");
	await expect(pick.getByRole("link", { name: "Listen" })).toHaveAttribute(
		"href",
		/\?listen$/,
	);
	await expect(
		pick.getByRole("link", { name: "Continue reading" }),
	).toHaveAttribute("href", /\?resume$/);
	await page.clock.fastForward(32000);
	await expect(page.getByText("Between books")).toBeVisible();
	await expect(page.getByText("Try a quick recall")).toBeVisible();
	await page.clock.runFor(600);
	await page.locator(".fy-pick img").evaluate(async (img) => {
		if (img instanceof HTMLImageElement) await img.decode().catch(() => {});
	});
	await page.screenshot({
		path: info.outputPath("returning.png"),
		fullPage: true,
		animations: "disabled",
	});
	await page.getByText("Try a quick recall").click();
	await expect(page.getByLabel("Your answer")).toBeVisible();
	await page.keyboard.press("Escape");
	await pick.getByRole("link", { name: "Continue reading" }).click();
	await expect(page.locator(".volume")).toBeVisible();
});

test("signed-in readers can manage Cowork from For you", async ({
	page,
	baseURL,
}) => {
	test.skip(
		!process.env.RIFFLE_COWORK_SECRET,
		"Requires the isolated test connector",
	);
	await withReader(page, baseURL, async () => {
		await page.goto("/for-you");
		await page.locator(".fy-settings summary").click();
		const setting = page.getByLabel("Use Cowork suggestions");
		await setting.check();
		await expect(
			page.getByText("Waiting for a weekly suggestion."),
		).toBeVisible();
		await setting.uncheck();
		await expect(setting).not.toBeChecked();
		await expect(setting).toBeEnabled();
		await page.goto("/stats");
		await page.locator(".this-week summary").click();
		await expect(page.getByLabel("Use Cowork suggestions")).not.toBeChecked();
	});
});

test("a bookmarked volume preserves the resume intent and reader preview on refresh", async ({
	page,
}) => {
	await page.goto("/?preview=reader#/volume/pride-and-prejudice-v1-1/0?resume");
	await expect(page).toHaveURL(
		"/volume/pride-and-prejudice-v1-1/0?resume&preview=reader",
	);
	await expect(page.locator(".volume")).toBeVisible();
	await page.reload();
	await expect(page.locator(".volume")).toBeVisible();
});

test("a direct weekly plan keeps dates on one line across a month boundary", async ({
	page,
}) => {
	await page.clock.setFixedTime(new Date(2026, 11, 29, 12));
	await page.goto("/for-you");
	const dates = page.locator(".fy-days button b");
	await expect(dates).toHaveCount(7);
	await page.evaluate(() => document.fonts.ready);
	for (const width of [320, 390, 430, 768, 1440]) {
		await page.setViewportSize({ width, height: 844 });
		const wrapped = await dates.evaluateAll((nodes) =>
			nodes
				.filter((node) => {
					const range = document.createRange();
					range.selectNodeContents(node);
					return range.getClientRects().length > 1;
				})
				.map((node) => node.textContent),
		);
		expect(wrapped, `wrapped dates at ${width}px`).toEqual([]);
	}
});
