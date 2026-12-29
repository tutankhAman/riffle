import { expect, test } from "@playwright/test";
test("Profile reopens exact liked and saved cards after reload", async ({
	page,
}, info) => {
	await page.goto("/discover/capone");
	await page.getByLabel("Like idea").click();
	await page.getByLabel("Save idea").click();
	await page.getByRole("link", { name: "Profile", exact: true }).click();
	const tabs = page.getByRole("navigation", { name: "Profile sections" });
	await tabs.getByText("Liked").click();
	await page.reload();
	const card = page.locator(".journal-card");
	await expect(card).toHaveAttribute("href", "/discover/capone");
	await expect(card).toContainText("Capone");
	await page.screenshot({ path: info.outputPath("liked.png") });
	await card.click();
	await expect(page.getByLabel("Like idea")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.getByLabel("Like idea").click();
	await page.goBack();
	await expect(page.getByText("No liked cards yet")).toBeVisible();
	await tabs.getByText("Saved").click();
	await expect(card).toHaveAttribute("href", "/discover/capone");
	await card.click();
	await expect(page.getByLabel("Save idea")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(page.getByLabel("Like idea")).toHaveAttribute(
		"aria-pressed",
		"false",
	);
});
