import { test, expect } from "@playwright/test";

test("book likes are shared across Greene stories without sharing bookmarks", async ({
	page,
}) => {
	await page.goto("/#/discover/capone");
	const like = page.getByRole("button", { name: "Like book" });
	const save = page.getByRole("button", { name: "Save idea" });
	await like.click();
	await save.click();
	await page.getByRole("link", { name: "Follow the money" }).click();
	await expect(page.getByText("Capone gave him $5,000.")).toBeVisible();
	await expect(page.getByText(/Source text unavailable/)).toBeVisible();
	await page.goBack();
	await page.getByLabel("Next story").click();
	await expect(
		page.getByRole("link", { name: "Meet the passengers" }),
	).toBeVisible();
	await page.getByLabel("Next story").click();
	await expect(like).toHaveAttribute("aria-pressed", "true");
	await expect(save).toHaveAttribute("aria-pressed", "false");
	await like.click();
	await expect(like).toHaveAttribute("aria-pressed", "false");
	await page.getByRole("link", { name: "Watch the trick" }).click();
	await expect(page.getByText("The critic moved.")).toBeVisible();
	await page.goBack();
	await page.getByLabel("Next story").click();
	await page.getByRole("link", { name: "Step inside the party" }).click();
	await expect(page.getByText(/Fouquet meant/)).toBeVisible();
});

test("quote is located in its chapter", async ({ page }) => {
	await page.goto("/#/discover/bell");
	const quote = await page.getByRole("heading").innerText();
	await page.getByRole("link", { name: "Open the ledger" }).click();
	await expect(page.locator("mark")).toHaveText(quote);
	await expect(page.locator("section p")).toHaveCount(5);
});
