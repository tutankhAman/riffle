import { expect, test } from "@playwright/test";

for (const signup of [false, true]) {
	test(`guest invitation after four distinct cards: ${signup ? "sign up" : "continue"}`, async ({
		page,
	}) => {
		await page.goto("/discover");
		const active = page.locator('.slide[data-active="true"] .card');
		const sheet = page.getByRole("dialog", { name: "Four cards in!" });
		await expect(active).toBeVisible();
		for (const key of [
			"ArrowDown",
			"ArrowUp",
			"ArrowDown",
			"ArrowDown",
			"ArrowDown",
			"ArrowDown",
		]) {
			await expect(sheet).toHaveCount(0);
			const before = page.url();
			await page.keyboard.press(key);
			await expect(page).not.toHaveURL(before);
		}
		await expect(sheet).toBeVisible();
		const fifth = page.url();
		if (signup) {
			await sheet.getByRole("link", { name: "Sign up" }).click();
			await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
		}
		await page.getByRole("button", { name: "Continue as guest" }).click();
		await expect(page).toHaveURL(fifth);
		await expect(active).toBeVisible();
		await expect(sheet).toHaveCount(0);
		await page.keyboard.press("ArrowDown");
		await expect(page).not.toHaveURL(fifth);
		await expect(sheet).toHaveCount(0);
	});
}
