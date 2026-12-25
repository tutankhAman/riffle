import { test, expect } from "@playwright/test";
test("guest can listen, expand, translate and return", async ({
	page,
}, info) => {
	await page.goto("/");
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({ path: info.outputPath("feed.png"), fullPage: true });
	await page.getByRole("button", { name: "Listen" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
	await page.getByText("Find out how").click();
	await expect(page.locator("audio")).toHaveCount(0);
	await expect(page.getByText(/He dropped/)).toBeVisible();
	await page.getByText("हिन्दी").click();
	await expect(page.locator("section")).toHaveAttribute("lang", "hi");
	await page.getByLabel("Preferences").click();
	await page.getByText("Large text").click();
	await page.goBack();
	await expect(page.getByText(/कंकड़/).first()).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({
		path: info.outputPath("reader.png"),
		fullPage: true,
	});
	await page.keyboard.press("Escape");
	await expect(page.getByText("Find out how")).toBeVisible();
});
test("save, library, book and narrow long title", async ({ page }) => {
	await page.goto("/");
	await page.getByLabel("Next story").click();
	await page.getByLabel("Save idea").click();
	await page.getByText("Library").click();
	await page.getByText(/Field Guide/).click();
	await expect(page.getByText(/Excerpt only/)).toBeVisible();
	await page.setViewportSize({ width: 320, height: 568 });
	expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
	await page.getByText("Read excerpt").click();
	await expect(page.getByText(/right shoes/)).toBeVisible();
});
test("Back restores the selected story action and invalid links recover", async ({
	page,
}) => {
	await page.goto("/#/discover/tide");
	await expect(page.getByText("Follow the tide")).toBeVisible();
	await page.keyboard.press("ArrowRight");
	await expect(page.getByText("Original excerpt")).toBeVisible();
	await page.goBack();
	await expect(page.getByText("Follow the tide")).toBeFocused({ timeout: 800 });
	await page.goto("/#/read");
	await expect(page.getByText("Page unavailable")).toBeVisible();
});
