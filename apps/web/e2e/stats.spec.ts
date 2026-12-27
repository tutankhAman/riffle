import { expect, test } from "@playwright/test";

test("Profile keeps the reader settings and the calendar can browse past periods", async ({
	page,
}) => {
	await page.goto("/#/preferences");
	await expect(page.locator('[data-page="profile"]')).toBeVisible();
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	await button("Reading preferences").click();
	const panel = page.getByRole("dialog", { name: "Reading preferences" });
	await expect(panel).toBeVisible();
	await panel.getByRole("button", { name: "Font", exact: true }).click();
	await expect(panel.getByText("Font family")).toBeVisible();
	await button("Close preferences").click();
	await page.locator('main a[href="#/stats"]').click();
	await expect(
		page.getByRole("heading", { name: "Reading stats" }),
	).toBeVisible();
	await expect(button("Next month")).toBeDisabled();
	await button("Previous month").click();
	await expect(button("Next month")).toBeEnabled();
	await page.locator(".day-grid button").first().click();
	await expect(
		page.getByText("No reading recorded on this day."),
	).toBeVisible();
	await button("Today").click();
	await button("Week").click();
	await expect(page.locator(".day-grid button")).toHaveCount(7);
	await button("Year").click();
	await expect(page.locator(".year-grid button")).toHaveCount(12);
	await page.locator(".year-grid button").first().click();
	await expect(button("Month")).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator(".day-grid button")).toHaveCount(31);
});
