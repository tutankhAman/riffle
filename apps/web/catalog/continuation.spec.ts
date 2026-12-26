import { expect, test } from "@playwright/test";

test.use({ hasTouch: true });

for (const [id, target, start] of [
	[
		"jane-eyre-v1-1",
		"h1",
		"I did so, not at first aware what was his intention",
	],
	[
		"beyond-good-and-evil-v1-1",
		".setup",
		"The problem of the value of truth presented itself",
	],
	[
		"the-hound-of-the-baskervilles-v1-1",
		".primary",
		"“I have, at least, a well-polished, silver-plated coffee-pot",
	],
] as const) {
	test("opens the first unread words of " + id, async ({ page }, info) => {
		await page.goto("/#/discover/" + id);
		const card = page.locator('[data-active="true"] .card ' + target);
		if (info.project.name === "phone") await card.tap();
		else await card.click();
		const first = page.locator("main article p").first();
		await expect(first).toBeInViewport();
		expect((await first.innerText()).startsWith(start)).toBe(true);
		await page.reload();
		await expect(first).toContainText(start);
		await page.locator(".continuation a").click();
		await expect(page.locator("[data-volume]").first()).toBeVisible();
	});
}
