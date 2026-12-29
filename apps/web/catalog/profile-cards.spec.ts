import { expect, test } from "@playwright/test";

test("Profile loads bookmarked catalog cards outside the current Discover page", async ({
	page,
}) => {
	const id = "pride-and-prejudice-v1-1";
	await page.goto("/discover/" + id);
	const card = page.locator('[data-active="true"]');
	await expect(card.locator("h1")).toBeVisible();
	const hook = (await card.locator("h1").innerText()).trim();
	await card.getByLabel("Like idea").click();
	await card.getByLabel("Save idea").click();
	await page.getByRole("link", { name: "Profile", exact: true }).click();
	await page.getByRole("link", { name: "Liked", exact: true }).click();
	await page.reload();
	const preview = page.locator(".journal-card");
	await expect(preview).toContainText(hook);
	await page.getByRole("link", { name: "Saved", exact: true }).click();
	await expect(preview).toContainText(hook);
	await preview.click();
	await expect(card.locator("h1")).toHaveText(hook);
	await expect(card.getByLabel("Like idea")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(card.getByLabel("Save idea")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
});
