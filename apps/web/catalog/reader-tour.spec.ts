import { expect, test } from "@playwright/test";
import { withReader } from "./reader-session";
const book = "/#/volume/pride-and-prejudice-v1-1/0";
test("first book offers a skippable tour once per new account", async ({
	page,
	baseURL,
}) => {
	await withReader(page, baseURL, async () => {
		await page.goto(book);
		await page
			.getByRole("button", { name: "Skip tour" })
			.click({ timeout: 6000 });
		await expect(page.locator(".reader-tour")).toHaveCount(0);
		await page.reload();
		await expect(page.locator(".pico-trigger")).toBeVisible();
		await expect(page.locator(".reader-tour")).toHaveCount(0);
	});
});
test("preview guides the reader without moving the book", async ({ page }) => {
	await page.goto("/?preview=reader" + book.slice(1));
	const tour = page.locator(".reader-tour");
	await expect(tour).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	const text = page.locator(".volume-text");
	const box = await text.boundingBox();
	for (const title of [
		"Turn the page",
		"Find a chapter",
		"Make it yours",
		"Keep a passage",
		"Listen along",
		"Meet Pico",
	]) {
		await expect(tour.locator("strong")).toHaveText(title);
		await expect(page.locator(".tour-focus")).toBeVisible();
		await expect(tour).toBeInViewport({ ratio: 0.99 });
		await expect(page.locator(".pico-invite")).toHaveCount(0);
		expect(await text.boundingBox()).toEqual(box);
		await tour.locator("button").last().click();
	}
	await expect(tour).toHaveCount(0);
	await page.reload();
	await expect(tour).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(tour).toHaveCount(0);
	await expect(text).toBeVisible();
});
