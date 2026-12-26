import { test, expect } from "@playwright/test";

test("read uncited paragraphs, jump to a chapter and resume without generating audio", async ({
	page,
}, info) => {
	const id = "pride-and-prejudice-v1-1";
	const calls: string[] = [];
	await page.addInitScript(() =>
		localStorage.setItem("riffle:mute-hooks", "true"),
	);
	page.on("request", (r) => {
		if (r.url().includes("/v1/audio/") && r.method() === "POST")
			calls.push("write");
	});
	await page.goto("/#/book/" + id);
	await page.getByRole("link", { name: "Read or listen", exact: true }).click();
	await expect(page.locator('[data-volume="0"]')).toContainText(
		"universally acknowledged",
	);
	await expect(page.locator('[data-volume="3"]')).toContainText("Mr. Bennet");
	const trigger = page.getByRole("button", { name: "Go to chapter" });
	await trigger.click();
	const menu = page.getByRole("dialog", { name: "Contents" });
	await expect(menu.getByRole("listitem")).toHaveCount(61);
	await expect(menu.locator("[aria-current]")).toHaveText("Chapter 1");
	await page.keyboard.press("ArrowDown");
	await expect(
		menu.getByRole("button", { name: "Chapter 2", exact: true }),
	).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(menu).toBeHidden();
	await trigger.click();
	const target = menu.getByRole("button", { name: "Chapter 7", exact: true });
	const chapterStart = Number(await target.getAttribute("value"));
	await target.click();
	await expect(menu).toBeHidden();
	await expect(
		page.locator('[data-volume="' + chapterStart + '"]'),
	).toBeInViewport();
	if (info.project.name === "desktop") {
		await page.getByRole("button", { name: "Next page" }).click();
	} else {
		await page.locator(".volume-text").hover();
		await page.mouse.wheel(0, 1200);
	}
	await expect(
		page.locator('[data-volume="' + chapterStart + '"]'),
	).not.toBeInViewport();
	await page.waitForTimeout(2400);
	await page.goto("/#/library");
	await expect(
		page.getByRole("heading", { name: "Continue reading" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Current", exact: true }).click();
	const resume = page.getByRole("link", { name: /Resume book/ }).first();
	await expect(resume).toBeVisible();
	const href = (await resume.getAttribute("href"))!;
	expect(href).toMatch(/\/\d+\?resume$/);
	const start = Number(href.split("?")[0]!.split("/").at(-1));
	expect(start).toBeGreaterThan(chapterStart);
	await expect(
		page.locator(".current-book").getByRole("link", { name: "Listen" }),
	).toHaveAttribute("href", href.replace("?resume", "?listen"));
	// Visiting a different card from this book does not displace the saved place.
	await page.goto("/#/read/" + id);
	await expect(page.locator('[data-volume="0"]')).toBeInViewport();
	await page.waitForTimeout(3200);
	await page.goto("/#/library");
	await expect(resume).toHaveAttribute("href", href);
	await resume.click();
	await expect(page.locator('[data-volume="' + start + '"]')).toBeInViewport();
	expect(calls).toHaveLength(0);
});

test("a mid-paragraph bookmark survives reload and a change of screen size", async ({
	page,
}) => {
	await page.goto("/#/read/beyond-good-and-evil-v1-1");
	const first = page.locator('[data-volume="3"]');
	await expect(first.locator("mark.card-excerpt")).toBeInViewport();
	await page.waitForTimeout(2600);
	await page.goto("/#/library");
	await expect(page.getByRole("link", { name: "Resume book" })).toBeVisible();
	await page.reload();
	await page.setViewportSize(
		page.viewportSize()?.width === 390
			? { width: 1440, height: 900 }
			: { width: 390, height: 844 },
	);
	await page.getByRole("link", { name: "Resume book" }).click();
	await expect(first).toBeInViewport();
	await expect(first).toHaveText(/^Granted that we want the truth/);
	await expect(first).toHaveAttribute("data-trim", "793");
});

test("native reading keys update Library in scroll mode", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/#/volume/pride-and-prejudice-v1-1/0");
	const text = page.locator(".volume-text");
	await expect(text).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	await text.press("End");
	await expect.poll(() => text.evaluate((n) => n.scrollTop)).toBeGreaterThan(0);
	await page.goto("/#/library");
	await expect(page.getByRole("link", { name: "Resume book" })).toHaveAttribute(
		"href",
		/\/[1-9]\d*\?resume$/,
	);
});
