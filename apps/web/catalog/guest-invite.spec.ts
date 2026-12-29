import { expect, test } from "@playwright/test";
for (const login of [false, true]) {
	test(`first visit through final invitation and ${login ? "login" : "guest continuation"}`, async ({
		page,
	}, info) => {
		const capture = async (name: string) => {
			if (process.env.RIFFLE_RECORD) await page.waitForTimeout(440);
			if (process.env.RIFFLE_RECORD)
				await page.screenshot({ path: info.outputPath(name + ".png") });
		};
		await page.goto("/discover");
		await expect(
			page.getByRole("heading", { name: "Welcome to Riffle" }),
		).toBeVisible();
		await page.evaluate(() => document.fonts.ready);
		await capture("welcome");
		await page.getByRole("button", { name: "Show me around" }).click();
		await expect(page.locator('[data-hint="browse"]')).toBeVisible();
		await capture("browse");
		await page.keyboard.press("ArrowDown");
		await expect(page.locator('[data-hint="open"]')).toBeVisible();
		const openHint = page.locator('[data-hint="open"]');
		const desktop = page.viewportSize()!.width >= 960;
		await expect(openHint).toContainText(
			desktop ? "Open the book here" : "Swipe left to open the book",
		);
		await expect(openHint).toHaveAttribute(
			"data-side",
			desktop ? "above" : "gesture",
		);
		await capture("open");
		const tip = await page.locator('[data-hint="open"]').boundingBox();
		const link = await page
			.locator('[data-active="true"] .continue .primary')
			.boundingBox();
		expect(tip!.y + tip!.height).toBeLessThan(link!.y);

		await page.locator('[data-active="true"] .continue .primary').click();
		await expect(page.getByText("Back to feed", { exact: true })).toBeVisible();
		await capture("turn");
		await page.keyboard.press("ArrowRight");
		await expect(page.locator('[data-hint="return"]')).toBeVisible();
		await capture("return");
		await page.getByRole("button", { name: "Back", exact: true }).click();
		await expect(page.locator('[data-hint="save"]')).toBeVisible();
		await capture("save");
		await page.getByRole("button", { name: "Save idea" }).click();
		const sheet = page.getByRole("dialog");
		await expect(sheet).toBeVisible();
		await capture("end");
		if (login) {
			await sheet.getByRole("link", { name: "Log in" }).click();
			await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
		}
		await page.getByRole("button", { name: "Continue as guest" }).click();
		await expect(page.locator("[data-active=true] .card")).toBeVisible();
		await page.reload();
		await expect(page.locator("[data-active=true] .card")).toBeVisible();
		await expect(
			page.locator(".walkthrough,.tour-welcome,.guest-invite"),
		).toHaveCount(0);
	});
}
