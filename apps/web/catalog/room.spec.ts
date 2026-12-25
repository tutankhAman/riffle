import { expect, test } from "@playwright/test";

test("compare sources without adding likes and find a title", async ({
	page,
}) => {
	await page.addInitScript(() =>
		localStorage.setItem("riffle:mute-hooks", "true"),
	);
	await page.goto("/#/library");
	await page.getByRole("link", { name: /Reading room/ }).click();
	await expect(page.getByText(/lines are fictional/)).toBeVisible();
	await page.getByRole("button", { name: "Restraint" }).click();
	await expect(page.getByText(/You chose Restraint/)).toBeVisible();
	const links = page.locator(".room-source");
	await expect(links).toHaveCount(6);
	for (let i = 0; i < 6; i++) {
		const link = links.nth(i);
		const href = await link.getAttribute("href");
		await link.click();
		await expect(
			page.locator(
				'[data-chapter="' + href!.split("/")[2] + '"][data-paragraph="1"]',
			),
		).toBeInViewport();
		await page.goBack();
		await expect(
			page.getByRole("heading", { name: "Reading room" }),
		).toBeVisible();
	}
	await page.getByRole("button", { name: /Browse all books/ }).click();
	const input = page.getByLabel("Title or author");
	await expect(input).toBeFocused();
	await input.fill("zzzz");
	await expect(page.getByText(/No matches/)).toBeVisible();
	await input.fill("Austen");
	await expect(page.locator(".room .book").first()).toBeVisible();
	await page.goto("/#/library");
	await page.getByRole("button", { name: "Liked", exact: true }).click();
	await expect(page.getByText(/No books here/)).toBeVisible();
	await page.goto("/#/profile");
	await page.getByRole("button", { name: "This month" }).click();
	await expect(page.getByText(/three days this month/)).toBeVisible();
});
