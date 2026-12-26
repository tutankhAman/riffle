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
			const first = page.locator("mark.card-excerpt").first();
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
			expect(original.indexOf(quote + " " + start)).toBeGreaterThan(0);
			const lead = await first.evaluate(
				(mark) =>
					mark.getClientRects()[0]!.top -
					mark.closest("article")!.getBoundingClientRect().top,
			);
			expect(lead).toBeGreaterThan(50);
			if (id.startsWith("alices-")) {
				const chase = page.locator('[data-volume="2"]');
				await expect(chase).toContainText(
					"a watch out of its waistcoat-pocket",
				);
				await expect(chase).toBeInViewport();
			}
			await page.reload();
			await expect(highlight.first()).toBeInViewport();
			expect((await highlight.allTextContents()).join(" ")).toBe(quote);
			await expect(page.locator(".prepared-answer")).toHaveCount(0);
			await expect(
				page.getByRole("button", { name: /Listen from here|Start listening/ }),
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

test("the chapter menu returns to the full opening before the card", async ({
	page,
}) => {
	await page.goto("/#/read/alices-adventures-in-wonderland-v1-1");
	await expect(page.locator(".card-excerpt")).toBeInViewport();
	await page.getByRole("button", { name: "Go to chapter" }).click();
	await page
		.getByRole("dialog", { name: "Contents" })
		.getByRole("button", { name: "Read from chapter start", exact: true })
		.click();
	const beginning = page.locator('[data-volume="0"]');
	await expect(beginning).toContainText(
		"Alice was beginning to get very tired",
	);
	await expect(beginning).toBeInViewport();
});

test("book-wide progress and story marker survive a chapter jump", async ({
	page,
}) => {
	await page.goto("/#/read/pride-and-prejudice-v1-20");
	const bar = page.getByRole("progressbar", { name: "Book position" });
	const marker = page.getByRole("button", {
		name: "Return to highlighted story",
	});
	await expect(marker).toBeInViewport();
	const position = Number(await bar.getAttribute("value"));
	expect(position).toBeGreaterThan(10);
	const originalMarker = await marker.getAttribute("style");
	const quote = await page.locator("mark.card-excerpt").first().innerText();
	await page.getByRole("button", { name: "Go to chapter" }).click();
	await page
		.getByRole("dialog", { name: "Contents" })
		.getByRole("button", { name: "Chapter 1", exact: true })
		.click();
	await expect(bar).toHaveAttribute("value", "0");
	await expect(marker).toHaveAttribute("style", originalMarker!);
	await marker.click();
	await expect(page.locator("mark.card-excerpt").first()).toBeInViewport();
	await expect(page.locator("mark.card-excerpt").first()).toHaveText(quote);
	await expect(bar).toHaveAttribute("value", String(position));
	await page.getByRole("button", { name: "Next page" }).click();
	await expect
		.poll(async () => Number(await bar.getAttribute("value")))
		.toBeGreaterThan(position);
	await expect(marker).toHaveAttribute("style", originalMarker!);
});
