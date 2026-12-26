import { expect, type Page } from "@playwright/test";

export async function nextStory(page: Page, previous = false) {
	const next = page.getByLabel(previous ? "Previous story" : "Next story");
	await expect(next).toBeEnabled();
	if (await next.isVisible()) await next.click();
	else await page.getByRole("main").press(previous ? "ArrowUp" : "ArrowDown");
}

export async function preferences(page: Page) {
	const menu = page.getByRole("button", { name: "Open sidebar" });
	await expect(page.getByRole("main")).toBeVisible();
	if (await menu.isVisible()) await menu.click();
	await page.getByLabel("Preferences").click();
}
