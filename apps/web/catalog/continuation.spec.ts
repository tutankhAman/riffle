import { expect, test } from "@playwright/test";

test.use({ hasTouch: true });

for (const [id, target, start] of [
	[
		"alices-adventures-in-wonderland-v1-1",
		".primary",
		"The rabbit-hole went straight on",
	],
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
	test(
		"highlights the exact card then continues into " + id,
		async ({ page }, info) => {
			await page.goto("/#/discover/" + id);
			const active = page.locator('[data-active="true"] .card');
			const quote =
				(await active.locator(".setup").innerText()) +
				" " +
				(await active.locator("h1").innerText());
			const card = page.locator('[data-active="true"] .card ' + target);
			if (info.project.name === "phone") await card.tap();
			else await card.click();
			const first = page.locator("main article p").first();
			await expect(first).toBeInViewport();
			await expect(
				page.getByRole("button", { name: "Reading preferences" }),
			).toBeInViewport();
			expect(
				await first.evaluate((p) => p.getBoundingClientRect().right),
			).toBeLessThanOrEqual(page.viewportSize()!.width);
			const highlight = page.locator("mark.card-excerpt");
			await expect(highlight.first()).toBeInViewport();
			expect((await highlight.allTextContents()).join(" ")).toBe(quote);
			const original = (
				await page.locator("main article p").allTextContents()
			).join(" ");
			expect(original.startsWith(quote + " " + start)).toBe(true);
			await page.reload();
			await expect(highlight.first()).toBeInViewport();
			expect((await highlight.allTextContents()).join(" ")).toBe(quote);
			await expect(page.locator(".prepared-answer")).toHaveCount(0);
			await expect(
				page.getByRole("button", { name: "Listen from here" }),
			).toBeVisible();
			await expect(page.locator(".volume-text")).not.toHaveCSS(
				"column-count",
				"2",
			);
			await page.getByRole("button", { name: "Next page" }).click();
			await expect
				.poll(() =>
					page
						.locator(".volume-text")
						.evaluate((el) => el.scrollLeft + el.scrollTop),
				)
				.toBeGreaterThan(0);
			await expect(page.locator("[data-volume]").first()).toBeVisible();
		},
	);
}

test("page turns across multiple windows preserve the passage on reflow", async ({
	page,
}, info) => {
	await page.goto("/#/volume/jane-eyre-v1-1/0");
	const text = page.locator(".volume-text");
	await expect(text).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	const next = page.getByRole("button", { name: "Next page" });
	for (let i = 0; i < 28; i++) {
		await next.click();
		if (await page.locator('[data-volume="48"]').count()) break;
	}
	await expect(page.locator('[data-volume="48"]')).toHaveCount(1);
	await page.waitForTimeout(250);
	const at = await text.evaluate((el) => {
		const box = el.getBoundingClientRect();
		return [...el.querySelectorAll("[data-volume]")]
			.find((p) =>
				[...p.getClientRects()].some(
					(r) =>
						r.left < box.right &&
						r.right > box.left &&
						r.bottom > box.top + 6 &&
						r.top < box.bottom,
				),
			)
			?.getAttribute("data-volume");
	});
	expect(Number(at)).toBeGreaterThan(0);
	await page.setViewportSize(
		info.project.name === "desktop"
			? { width: 360, height: 760 }
			: { width: 1280, height: 800 },
	);
	await expect(page.locator('[data-volume="' + at + '"]')).toBeInViewport();
	await page.getByRole("button", { name: "Previous page" }).click();
	await expect(text).toBeVisible();
});
