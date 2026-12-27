import { expect, type Page } from "@playwright/test";

export async function nextStory(page: Page, previous = false) {
	const next = page.getByLabel(previous ? "Previous story" : "Next story");
	await expect(next).toBeEnabled();
	if (await next.isVisible()) await next.click();
	else await page.getByRole("main").press(previous ? "ArrowUp" : "ArrowDown");
}

export async function preferences(page: Page) {
	await page.getByRole("link", { name: "Profile", exact: true }).click();
}
