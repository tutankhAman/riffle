import { expect, test } from "@playwright/test";

for (const [label, path] of [
	["Discover", "/discover"],
	["My library", "/library"],
] as const) {
	test("missing page opens " + label, async ({ page }) => {
		await page.goto("/read");
		const card = page.locator(".recovery");
		await expect(
			card.getByRole("heading", { name: "Page unavailable" }),
		).toBeVisible();
		await expect
			.poll(() =>
				card
					.locator("img")
					.evaluate((img: HTMLImageElement) => img.naturalWidth),
			)
			.toBeGreaterThan(0);
		const action = card.getByRole("link", { name: label });
		await expect(action).toBeInViewport({ ratio: 1 });
		await action.click();
		await expect(page).toHaveURL(path);
		await expect(card).toHaveCount(0);
	});
}
test("an unavailable reader offers a route back to Friends", async ({
	page,
}) => {
	await page.goto("/friends/reader/unknown");
	const card = page.locator(".recovery");
	await expect(
		card.getByRole("heading", { name: "Reader unavailable" }),
	).toBeVisible();
	await card.getByRole("link", { name: "Back to Friends" }).click();
	await expect(page).toHaveURL("/friends");
	await expect(card).toHaveCount(0);
});
