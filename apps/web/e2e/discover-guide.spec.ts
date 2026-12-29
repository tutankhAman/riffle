import { expect, test } from "@playwright/test";

test("Discover shows the judges guide on the card or under Zen", async ({
	page,
}) => {
	await page.goto("/discover");
	await page.getByText("Skip tour", { exact: true }).first().click();
	const trigger = page.getByRole("button", { name: /Sarvam.*For judges/ });
	const panel = page.getByRole("region", { name: "For judges" });
	for (const [width, height] of [
		[320, 568],
		[390, 844],
		[768, 1024],
		[960, 720],
		[1440, 900],
	] as const) {
		await page.setViewportSize({ width, height });
		await expect(trigger).toBeInViewport({ ratio: 1 });
		if (width < 960) {
			await expect(
				page
					.locator('.slide[data-active="true"] .card')
					.getByRole("button", { name: /Sarvam/ }),
			).toBeVisible();
			await expect(trigger).toHaveText("");
		} else {
			await expect(trigger).toHaveText("For judges");
			const toggle = await page.locator(".view-toggle").boundingBox();
			expect((await trigger.boundingBox())?.y).toBeGreaterThanOrEqual(
				(toggle?.y ?? 0) + (toggle?.height ?? 0),
			);
		}
		await trigger.click();
		await expect(panel).toBeInViewport({ ratio: 1 });
		await expect(
			panel.getByRole("link", { name: /Watch the product demo/ }),
		).toHaveAttribute("href", "https://youtu.be/UMfIdvUWmFc");
		const icons = panel.locator("li img");
		await expect(icons).toHaveCount(11);
		await expect
			.poll(() =>
				icons.evaluateAll((images) =>
					images.every(
						(img) => img instanceof HTMLImageElement && img.naturalWidth > 0,
					),
				),
			)
			.toBe(true);
		await icons.last().scrollIntoViewIfNeeded();
		await expect(icons.last()).toBeInViewport();
		await page.keyboard.press("Escape");
		await expect(panel).toBeHidden();
	}
});

test("For you opens directly with a compact header and usable week on phones", async ({
	page,
}) => {
	await page.goto("/for-you");
	for (const width of [320, 375, 390, 430, 768]) {
		await page.setViewportSize({ width, height: 740 });
		await expect(page.locator(".for-you header")).toHaveCSS("display", "flex");
		await expect(page.locator(".fy-days button")).toHaveCount(7);
		await page.locator(".fy-settings summary").click();
		await expect(page.locator(".fy-settings > div")).toBeInViewport({
			ratio: 1,
		});
		await page.keyboard.press("Escape");
		const day = page.locator(".fy-days button").last();
		await day.click();
		await expect(day).toHaveAttribute("aria-pressed", "true");
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBe(width);
	}
});
