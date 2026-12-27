import { expect, test } from "@playwright/test";

test("old bookmarks upgrade in place, then clean links support Back and Forward", async ({
	page,
}) => {
	await page.goto("/#/for-you");
	await expect(page).toHaveTitle("For you · Riffle");
	await expect(page).toHaveURL("/for-you");
	const library = page.getByRole("link", { name: "Library", exact: true });
	await expect(library).toHaveAttribute("href", "/library");
	const navigationCount = await page.evaluate(() => history.length);
	const documentId = await page.evaluate(() => performance.timeOrigin);
	await library.click();
	await expect(page).toHaveURL("/library");
	expect(await page.evaluate(() => history.length)).toBe(navigationCount + 1);
	await page.goBack();
	await expect(page).toHaveURL("/for-you");
	await expect(page.getByRole("heading", { name: "For you" })).toBeVisible();
	await page.goForward();
	await expect(page).toHaveURL("/library");
	expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentId);
	await page.reload();
	await expect(page.locator('[data-page="library"]')).toBeVisible();
});
test("deep links preserve query parameters and ordinary fragments", async ({
	page,
}) => {
	await page.goto("/?visit=2#/source/mirror/3");
	await expect(page).toHaveURL("/source/mirror/3?visit=2");
	await expect(page.locator("#mirror-3")).toBeVisible();
	await page.reload();
	await expect(page.locator("#mirror-3")).toBeVisible();
	await page.goto("/stats#activity");
	await expect(page.locator('[data-page="stats"]')).toBeVisible();
	await expect(page).toHaveURL("/stats#activity");
});
