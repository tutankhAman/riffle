import { defaults, styleKey } from "../src/reader/readingStyles";
import { expect, test } from "@playwright/test";
import { withReader } from "./reader-session";
const book = "/#/volume/pride-and-prejudice-v1-1/0";
test("first book offers a skippable tour once per new account", async ({
	page,
	baseURL,
}) => {
	const password = crypto.randomUUID();
	await page.goto("/#/login");
	await page.getByRole("button", { name: "Sign up", exact: true }).click();
	for (const [label, value] of Object.entries({
		Name: "Mira Patel",
		Email: crypto.randomUUID() + "@example.com",
		Password: password,
		"Confirm password": password,
	}))
		await page.getByLabel(label, { exact: true }).fill(value);
	await page.getByRole("button", { name: "Create account" }).click();
	try {
		await page.getByRole("button", { name: "Skip", exact: true }).click();
		await expect(page.getByText("Synced", { exact: true })).toBeVisible();
		await page.goto(book);
		await page.getByRole("button", { name: "Skip tour" }).click();
		await page.reload();
		await expect(page.locator(".pico-trigger")).toBeVisible();
		await expect(page.locator(".reader-tour")).toHaveCount(0);
	} finally {
		await page.request.post("/api/auth/delete-user", {
			headers: { origin: new URL(baseURL!).origin },
			data: { password },
		});
	}
});
test("guests and returning accounts completing setup get no automatic tour", async ({
	page,
	baseURL,
}) => {
	async function check() {
		await page.goto(book);
		await expect(page.locator(".pico-trigger")).toBeVisible();
		await expect(page.locator(".reader-tour")).toHaveCount(0);
	}
	await check();
	await withReader(page, baseURL, check);
});
test.describe("direction practice", () => {
	test.use({ hasTouch: true });
	test("phone tips describe swipes for the selected reading mode", async ({
		page,
	}) => {
		test.skip(page.viewportSize()!.width > 600, "Phone gestures");
		for (const mode of ["scroll", "page"]) {
			await page.goto(book);
			await page.evaluate(
				({ key, prefs }) =>
					localStorage.setItem(key, JSON.stringify({ prefs, saved: [] })),
				{ key: styleKey(false), prefs: { ...defaults(false), mode } },
			);
			await page.goto("/?preview=reader" + book.slice(1));
			await expect(page.locator(".volume-text")).toHaveAttribute(
				"data-mode",
				mode,
			);
			await expect(page.locator(".reader-tour")).toContainText(
				mode === "page" ? "Swipe left or tap right" : "Swipe up to read on",
			);
		}
	});
	test("both sides turn the real page without leaving the first tip", async ({
		page,
	}) => {
		await page.goto("/?preview=reader" + book.slice(1));
		const tour = page.locator(".reader-tour");
		await expect(tour).toBeVisible();
		await page.evaluate(() => document.fonts.ready);
		const { width, height } = page.viewportSize()!;
		const text = page.locator(".volume-text");
		const at = () => text.evaluate((el) => el.scrollLeft + el.scrollTop);
		const initial = await at();
		const tap = (x: number) =>
			width < 600
				? page.touchscreen.tap(x, height * 0.42)
				: page.mouse.click(x, height * 0.42);
		await tap(width - 10);
		await expect.poll(at).toBeGreaterThan(initial + 100);
		await expect(tour).toBeVisible();
		await tap(10);
		await expect.poll(at).toBeLessThan(initial + 2);
		await expect(tour).toBeVisible();
		await tap(width / 2);
		await expect(tour).toHaveCount(0);
		await expect(page.locator(".volume")).toHaveAttribute("data-quiet", "true");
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
		...(page.viewportSize()!.width < 600 ? [] : ["Choose a language"]),
		"Keep a passage",
		"Listen along",
		"Meet Pico",
	]) {
		await expect(tour.locator("strong")).toHaveText(title);
		if (title === "Make it yours" && page.viewportSize()!.width < 600)
			await expect(tour).toContainText("Read and listen in");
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
