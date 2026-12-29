import { expect, test } from "@playwright/test";
import { withReader } from "./reader-session";

test("a skipped guest bookmark can be copied once without moving likes or clearing the guest copy", async ({
	page,
	baseURL,
}) => {
	const id = "pride-and-prejudice-v1-1";
	await page.goto(`/discover/${id}`);
	await page.getByRole("button", { name: "Skip tour" }).click();
	const card = page.locator('[data-active="true"]');
	await card.getByLabel("Like idea").click();
	await card.getByLabel("Save idea").click();
	await expect(card.getByLabel("Save idea")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.getByRole("link", { name: "Profile", exact: true }).click();
	await page.getByRole("link", { name: "Saved", exact: true }).click();
	await expect(page.locator(".journal-card")).toHaveCount(1);
	await withReader(page, baseURL, async () => {
		const click = (name: string) =>
			page.getByRole("button", { name, exact: true }).click();
		await click("Skip tour");
		await page.goto("/profile?saved");
		await expect(page.getByText("No saved cards yet")).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Recover guest bookmarks" }),
		).toBeVisible();
		await click("Recover guest bookmarks");
		await expect(page.getByText("1 bookmark to copy")).toHaveCount(0);
		await click("These are my bookmarks");
		await expect(page.getByText("1 bookmark to copy")).toBeVisible();
		await page.context().setOffline(true);
		await click("Copy bookmarks");
		await expect(page.getByText(/Sync paused/).first()).toBeVisible();
		await page.context().setOffline(false);
		await page.getByRole("link", { name: "View saved ideas" }).click();
		await expect(page.locator(".journal-card")).toBeInViewport();
		await expect(page.getByText("Synced", { exact: true })).toBeVisible();
		await page.reload();
		await expect(page.locator(".journal-card")).toHaveCount(1);
		await expect(
			page.getByRole("button", { name: "Recover guest bookmarks" }),
		).toBeVisible();
		await click("Recover guest bookmarks");
		await click("These are my bookmarks");
		await expect(page.getByText("1 already saved")).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Copy bookmarks" }),
		).toHaveCount(0);
		await page.locator(".journal-card").click();
		await expect(page).toHaveURL(new RegExp(`${id}$`));
		await expect(card.getByLabel("Like idea")).toHaveAttribute(
			"aria-pressed",
			"false",
		);
		await page.goto("/profile");
		await click("Sign out");
		await expect(page.getByText("Guest reader").first()).toBeVisible();
		await page.goto("/profile?saved");
		await expect(page.locator(".journal-card")).toHaveCount(1);
	});
});

test("checking an empty guest library leaves account bookmarks alone", async ({
	page,
	baseURL,
}) => {
	await withReader(page, baseURL, async () => {
		await page.getByRole("button", { name: "Skip tour" }).click();
		await page.locator('[data-active="true"]').getByLabel("Save idea").click();
		await page.getByRole("link", { name: "Profile", exact: true }).click();
		await expect(page.getByText("Synced", { exact: true })).toBeVisible();
		await page.goto("/profile?saved");
		await page.getByRole("button", { name: "Recover guest bookmarks" }).click();
		await page.getByRole("button", { name: "These are my bookmarks" }).click();
		await expect(
			page.getByText("No guest bookmarks on this browser."),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Copy bookmarks" }),
		).toHaveCount(0);
		await expect(page.locator(".journal-card")).toHaveCount(1);
	});
});
