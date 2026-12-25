import { expect, test } from "@playwright/test";
test("visual references", async ({ page }, info) => {
	for (const [name, path] of Object.entries({
		feed: "discover/crow",
		reader: "read/crow",
		source: "source/mirror/3",
		profile: "profile",
		book: "book/bell",
		preferences: "preferences",
		onboarding: "onboarding",
	})) {
		await page.goto("/#/" + path);
		await expect(page.getByRole("heading").first()).toBeVisible();
		await page.evaluate(() => document.fonts.ready);
		await page.screenshot({
			path: info.outputPath(name + ".png"),
			animations: "disabled",
		});
	}
});
