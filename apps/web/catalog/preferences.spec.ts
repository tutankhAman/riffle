import { expect, test } from "@playwright/test";

test("live reading preferences, layout and saved styles survive reopening", async ({
	page,
}) => {
	await page.goto("/read/jane-eyre-v1-1");
	const article = page.locator(".volume-text");
	const open = page.getByRole("button", { name: "Reading preferences" });
	const panel = page.getByRole("dialog", { name: "Reading preferences" });
	const choose = (name: string) =>
		panel.getByRole("button", { name, exact: true }).click();
	const initialMode = page.viewportSize()!.width < 900 ? "scroll" : "page";
	await expect(article).toHaveAttribute("data-mode", initialMode);
	await open.click();
	const tint = () =>
		panel.evaluate((el) => getComputedStyle(el).backgroundColor);
	const lightTint = await tint();
	await choose("Midnight");
	await expect.poll(tint).not.toBe(lightTint);
	await expect(article).toHaveCSS("color", "rgb(226, 222, 211)");
	await choose("Linen");
	await expect
		.poll(() =>
			page
				.locator(".volume")
				.evaluate((el) => getComputedStyle(el, "::before").backgroundImage),
		)
		.toContain("repeating-linear-gradient");
	await choose("Font");
	await expect(panel.getByRole("button", { name: "Baskerville" })).toHaveCSS(
		"font-family",
		/Baskerville/,
	);
	await choose("Baskerville");
	await expect(article).toHaveCSS("font-family", /Baskerville/);
	await choose("Inter");
	await panel.getByLabel("Font size").press("Home");
	await expect(article).toHaveCSS("font-size", "14px");
	await expect(article).toHaveCSS("font-family", /Inter Variable/);
	await choose("Layout");
	await choose("Pages");
	await expect(panel.getByText("Double", { exact: true })).toHaveCount(0);
	await expect(article).toHaveCSS("column-count", "1");
	await panel.getByLabel("Line spacing").press("End");
	await panel.getByLabel("First-line indent").press("End");
	await expect(article.locator("p + p").first()).toHaveCSS(
		"text-indent",
		"42px",
	);
	await expect
		.poll(() =>
			article.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight)),
		)
		.toBeCloseTo(33.6, 2);
	await choose("Save style");
	await panel.getByLabel("Style name").fill("After dark");
	await choose("Save");
	await choose("Reset");
	await expect(article).toHaveAttribute("data-mode", initialMode);
	await page.reload();
	await open.click();
	await choose("More");
	await choose("After dark");
	await page.keyboard.press("Escape");
	await expect(panel).toBeHidden();
	await expect(article).toHaveCSS("font-size", "14px");
	await page.reload();
	await expect(article).toHaveAttribute("data-mode", "page");
	await expect(article).toHaveCSS("font-size", "14px");
	await expect(article).toHaveCSS("color", "rgb(226, 222, 211)");
	await open.click();
	await choose("More");
	await choose("Rename After dark");
	await panel.getByLabel("Style name").fill("Late");
	await choose("Save");
	await choose("Delete Late");
	await expect(panel.getByRole("button", { name: "Late" })).toHaveCount(0);
});

test("narrator previews are independent of the saved book voice", async ({
	page,
}, info) => {
	const requests: string[] = [];
	await page.route("**/v1/audio/**", (r) => {
		requests.push(r.request().url());
		return r.abort();
	});
	await page.goto("/read/jane-eyre-v1-1");
	const prefs = page.getByRole("button", { name: "Reading preferences" });
	await prefs.click();
	const menu = page.getByRole("button", { name: "Narrator, Girish" });
	await menu.click();
	const sample = page.waitForResponse("**/v1/voice-demos/en/neha");
	await page.getByRole("button", { name: /Preview Neha/ }).click();
	expect((await sample).status()).toBe(200);
	await expect(page.locator(".voice-preview .lucide-square")).toBeVisible();
	await expect(
		page.getByRole("button", { name: /Stop preview of Neha/ }),
	).toBeVisible();
	await expect(page.getByRole("radio", { name: /Girish/ })).toBeChecked();
	await page.getByRole("radio", { name: /Neha/ }).check();
	await page
		.locator(".aa-panel")
		.screenshot({ path: info.outputPath("voices.png") });
	await page.keyboard.press("Escape");
	await expect(menu).toBeFocused();
	await menu.click();
	await expect(page.getByRole("radio", { name: /Girish/ })).toBeChecked();
	await page.getByRole("radio", { name: /Neha/ }).check();
	await page.getByRole("button", { name: "Use Neha" }).click();
	const selected = page.getByRole("button", { name: "Narrator, Neha" });
	await expect(selected).toBeVisible();
	expect(requests).toEqual([]);
	await page.reload();
	await prefs.click();
	await expect(selected).toBeVisible();
	await page.getByRole("button", { name: "Close preferences" }).click();
	await page.locator(".volume-audio .audio-trigger").click({ timeout: 5000 });
	await expect
		.poll(() =>
			requests.some((url) => new URL(url).searchParams.get("voice") === "neha"),
		)
		.toBe(true);
});

test("listening sheet keeps controls reachable through rotation and narrow layouts", async ({
	page,
}, info) => {
	await page.goto("/read/jane-eyre-v1-1");
	await page.locator(".aa-trigger").click();
	await page.getByRole("button", { name: "Midnight", exact: true }).click();
	await page.locator(".voice-trigger").click();
	const sheet = page.getByRole("dialog", { name: "Choose a narrator" });
	const last = sheet.getByRole("radio", { name: /Simran/ });
	await last.check();
	const confirm = sheet.getByRole("button", { name: "Use Simran" });
	for (const [width, height] of [
		[320, 568],
		[568, 320],
		[390, 844],
		[844, 390],
		[768, 1024],
		[1024, 768],
		[1440, 900],
	] as const) {
		await page.setViewportSize({ width, height });
		await expect(sheet).toBeInViewport({ ratio: 0.99 });
		await expect(confirm).toBeInViewport({ ratio: 1 });
		await expect(
			sheet.getByRole("button", { name: "Reading preferences" }),
		).toBeInViewport({ ratio: 1 });
		await expect(last).toBeChecked();
		await last.scrollIntoViewIfNeeded();
		await expect(last).toBeInViewport({ ratio: 0.98 });
		expect(
			await sheet.evaluate((el) =>
				Array.from(
					el.querySelectorAll<HTMLElement>(
						".voice-sheet,.voice-scroll,.voice-row,header,footer",
					),
				).every((n) => n.scrollWidth <= n.clientWidth + 1),
			),
		).toBe(true);
		if (width === 568 || width === 768)
			await sheet.screenshot({
				path: info.outputPath("midnight-" + width + ".png"),
			});
	}
	await sheet.getByRole("button", { name: "Reading preferences" }).click();
	await expect(
		page.getByRole("button", { name: "Narrator, Girish" }),
	).toBeFocused();
});

test("a missing sample can be retried without changing narrator or synthesizing book audio", async ({
	page,
}) => {
	await page.route("**/v1/voice-demos/en/girish", (r) =>
		r.fulfill({ status: 404 }),
	);
	await page.goto("/read/jane-eyre-v1-1");
	await page.locator(".aa-trigger").click();
	await page.locator(".voice-trigger").click();
	const sheet = page.locator(".voice-sheet");
	const preview = sheet.getByRole("button", { name: "Preview Girish" });
	await preview.click();
	await expect(sheet.getByRole("status")).toContainText("Preview unavailable");
	await page.unroute("**/v1/voice-demos/en/girish");
	await preview.click();
	await expect(sheet.locator(".lucide-square")).toBeVisible();
	await sheet.getByRole("button", { name: "Preview Shubh" }).click();
	await expect(preview).toBeVisible();
	await expect(sheet.locator(".lucide-square")).toHaveCount(1);
	await sheet.getByRole("button", { name: "Done" }).click();
	await expect(
		page.getByRole("button", { name: "Narrator, Girish" }),
	).toBeVisible();
});
