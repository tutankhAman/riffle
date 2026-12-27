import { nextStory, preferences } from "./navigation";
import { test, expect } from "@playwright/test";
test("guest can listen, expand, translate and return", async ({
	page,
}, info) => {
	await page.goto("/");
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({ path: info.outputPath("feed.png"), fullPage: true });
	await page.getByRole("button", { name: "Listen" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
	await page.getByText("Find out how").click();
	await expect(page.locator("audio")).toHaveCount(1);
	await expect(page.locator("audio")).toHaveJSProperty("paused", true);
	await expect(page.locator("audio")).not.toHaveAttribute("src", "/crow.wav");
	await expect(page.getByText(/He dropped/)).toBeVisible();
	await page.getByText("हिन्दी").click();
	await expect(page.locator("section")).toHaveAttribute("lang", "hi");
	const fontSize = () =>
		page
			.locator("section p")
			.first()
			.evaluate((p) => Number.parseFloat(getComputedStyle(p).fontSize));
	const original = await fontSize();
	await preferences(page);
	await page.getByText("Large text").click();
	await page.goBack();
	await expect(page.getByText(/कंकड़/).first()).toBeVisible();
	expect(await fontSize()).toBeGreaterThan(original);
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({
		path: info.outputPath("reader.png"),
		fullPage: true,
	});
	await page.keyboard.press("Escape");
	await expect(page.getByText("तरकीब जानें")).toBeVisible();
});
test("save, library, book and narrow long title", async ({ page }) => {
	await page.goto("/");
	await nextStory(page);
	await page.getByLabel("Save idea").click();
	await page.getByText("Library").click();
	await page
		.locator(".cover-grid")
		.getByText(/Field Guide/)
		.click();
	await page.locator(".desk-title a").click();
	await expect(page.getByText(/Excerpt only/)).toBeVisible();
	await page.setViewportSize({ width: 320, height: 568 });
	expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
	await page.getByText("Read excerpt").click();
	await expect(page.getByText(/right shoes/)).toBeVisible();
});
test("Back restores the selected story action and invalid links recover", async ({
	page,
}) => {
	await page.goto("/#/discover/tide");
	await expect(page.getByText("Follow the tide")).toBeVisible();
	await page.keyboard.press("ArrowRight");
	await expect(page.getByText("Original excerpt")).toBeVisible();
	await page.goBack();
	await expect(page.getByText("Follow the tide")).toBeFocused({ timeout: 800 });
	await page.goto("/#/read");
	await expect(page.getByText("Page unavailable")).toBeVisible();
});
test("focused controls keep their arrow keys", async ({ page }) => {
	await page.goto("/");
	const save = page.getByRole("button", { name: "Save idea" });
	await save.focus();
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowDown");
	await expect(save).toBeFocused({ timeout: 1000 });
	await expect(page.getByText("Find out how")).toBeVisible();
});
test("cancelling pending audio stays retryable without an error", async ({
	page,
}) => {
	await page.route("**/crow.wav", () => {});
	await page.goto("/");
	const request = page.waitForRequest("**/crow.wav");
	await page.getByRole("button", { name: "Listen" }).click();
	await request;
	const audio = page.locator("audio");
	await audio.evaluate((element) =>
		element.addEventListener(
			"pause",
			() => {
				element.dataset.cancelled = "true";
			},
			{ once: true },
		),
	);
	await page.locator(".listen").click();
	await expect(audio).toHaveAttribute("data-cancelled", "true");
	await expect(page.locator(".listen")).toHaveText("Listen");
});

test("sidebar keeps recent covers and progress accessible when collapsed", async ({
	page,
}, info) => {
	test.skip(info.project.name !== "desktop");
	await page.goto("/#/source/bell/2");
	const sidebar = page.getByRole("complementary", { name: "Sidebar" });
	const book = sidebar.getByRole("link", { name: /The Lightkeeper.*% read/ });
	await expect(book).toBeVisible();
	await expect(book.locator("img")).toBeVisible();
	await expect(book.locator("circle").last()).not.toHaveAttribute(
		"stroke-dasharray",
		"0 100",
		{ timeout: 8000 },
	);
	await sidebar.getByRole("button", { name: "Collapse sidebar" }).click();
	await expect(book.locator("img")).toBeVisible();
	await page.screenshot({ path: info.outputPath("compact.png") });
	await sidebar.getByRole("button", { name: "Search books" }).click();
	const input = sidebar.getByRole("searchbox");
	await expect(input).toBeFocused();
	await input.fill("Aesop");
	await sidebar.getByRole("link", { name: /Crow and the Pitcher/ }).click();
	await expect(page).toHaveURL(/book\/crow$/);
	await page.screenshot({ path: info.outputPath("expanded.png") });
	await book.click();
	await expect(page).toHaveURL(/source\/bell\/2$/);
});

test("mobile sidebar opens, searches, and dismisses without moving the feed", async ({
	page,
}, info) => {
	test.skip(info.project.name !== "phone");
	await page.goto("/");
	const trigger = page.getByRole("button", { name: "Open sidebar" });
	await expect(page.locator(".mobile-brand .logo")).toBeInViewport();
	await expect(page.locator(".pager .circle:visible")).toHaveCount(0);
	await expect(page.locator(".mobile-pill")).toBeInViewport();
	await expect(page.locator(".rail")).toHaveCSS("position", "relative");
	await trigger.click();
	const drawer = page.getByRole("dialog", { name: "Menu" });
	await expect(drawer.getByText("Recent reads")).toBeVisible();
	await expect(drawer.getByText("Choose interests")).toHaveCount(0);
	await expect(drawer.getByRole("link", { name: "Profile" })).toBeInViewport();
	await page.screenshot({ path: info.outputPath("drawer.png") });
	await page.keyboard.press("Escape");
	await expect(drawer).toBeHidden();
	await expect(trigger).toBeFocused();
	await trigger.click();
	await page.mouse.click(380, 300);
	await expect(drawer).toBeHidden();
	await trigger.click();
	await drawer.getByRole("searchbox").fill("Aesop");
	await drawer.getByRole("link", { name: /Crow and the Pitcher/ }).click();
	await expect(drawer).toBeHidden();
	await expect(page).toHaveURL(/book\/crow$/);
	await trigger.click();
	await drawer.getByRole("button", { name: "Close sidebar" }).click();
	await expect(drawer).toBeHidden();
});
