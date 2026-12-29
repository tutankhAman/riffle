import { expect, test } from "@playwright/test";

test.use({ hasTouch: true });

test.beforeEach(async ({ page }) => {
	await page.goto("/volume/pride-and-prejudice-v1-1/0");
	const text = page.locator(".volume-text");
	await expect(text).toBeVisible();
	await page.evaluate(async () => {
		await document.fonts.ready;
		await new Promise((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(resolve)),
		);
	});
});

test("outer thirds turn once, including the margins, while the middle toggles controls in place", async ({
	page,
}) => {
	const text = page.locator(".volume-text");
	const position = () =>
		text.evaluate((el) =>
			el.dataset.mode === "page" ? el.scrollLeft : el.scrollTop,
		);
	const { width, height } = page.viewportSize()!;
	const click = (x: number) =>
		width < 900
			? page.touchscreen.tap(width * x, height / 2)
			: page.mouse.click(width * x, height / 2);
	const origin = await position();
	const title = page.locator(".volume-name");
	const progress = page.getByRole("progressbar", { name: "Book position" });
	await click(0.99);
	const step = (await position()) - origin;
	expect(step).toBeGreaterThan(width * 0.5);
	await expect(progress).toBeVisible();
	await click(0.5);
	await expect(title).toBeHidden();
	await expect(progress).toBeHidden();
	expect(await position()).toBe(origin + step);
	await click(0.74);
	expect(Math.abs((await position()) - origin - 2 * step)).toBeLessThan(2);
	await click(0.26);
	expect(await position()).toBe(origin + step);
	await expect(title).toBeHidden();
	await click(0.5);
	await expect(title).toBeVisible();
	await expect(progress).toBeVisible();
	expect(await position()).toBe(origin + step);
	await click(0.01);
	expect(Math.abs((await position()) - origin)).toBeLessThan(2);
	await page.getByRole("button", { name: "Go to chapter" }).click();
	await expect(page.getByRole("dialog", { name: "Contents" })).toBeVisible();
	expect(Math.abs((await position()) - origin)).toBeLessThan(2);
});

test("phone controls overlay the full reading area without moving the passage", async ({
	page,
}) => {
	const { width, height } = page.viewportSize()!;
	test.skip(width > 600, "Phone reader");
	const text = page.locator(".volume-text");
	const chapter = text.locator("[data-volume='0']");
	const header = page.getByRole("button", { name: "Go to chapter" });
	const footer = page.getByRole("button", { name: "Next page" });
	await expect(chapter).toBeInViewport();
	const opening = await chapter.boundingBox();
	const bounds = (await text.boundingBox())!;
	expect(bounds.y).toBeCloseTo(0, 0);
	expect(bounds.height).toBeCloseTo(height, 0);
	await header.tap({ trial: true });
	await footer.tap({ trial: true });
	await page.touchscreen.tap(width / 2, height / 2);
	await expect(header).toBeHidden();
	await expect(footer).toBeHidden();
	expect(await text.boundingBox()).toEqual(bounds);
	expect(await chapter.boundingBox()).toEqual(opening);
	// Transparent toolbars must release their hit targets as well as their pixels.
	expect(
		await text.evaluate((el) =>
			[1, innerHeight - 2].every((y) =>
				el.contains(document.elementFromPoint(innerWidth / 2, y)),
			),
		),
	).toBe(true);
	await page.touchscreen.tap(width / 2, height / 2);
	await expect(header).toBeVisible();
	await expect(footer).toBeVisible();
	expect(await chapter.boundingBox()).toEqual(opening);
});

test("a center tap brings back both bars after scrolling on a phone", async ({
	page,
}) => {
	const { width, height } = page.viewportSize()!;
	test.skip(width >= 900, "Controls auto-hide on scroll on phones");
	const position = () =>
		page.locator(".volume-text").evaluate((el) => el.scrollTop);
	const initial = await position();
	await page.keyboard.press("ArrowDown");
	const title = page.locator(".volume-name");
	const progress = page.getByRole("progressbar", { name: "Book position" });
	await expect(title).toBeHidden();
	await expect(progress).toBeHidden();
	const top = await position();
	expect(top).toBeGreaterThan(initial);
	await page.touchscreen.tap(width / 2, height / 2);
	await expect(title).toBeVisible();
	await expect(progress).toBeVisible();
	expect(await position()).toBe(top);
});

test("a selection drag doesn't turn a page or hide controls", async ({
	page,
}) => {
	const text = page.locator(".volume-text");
	const box = await page.locator('[data-volume="0"]').boundingBox();
	if (!box) throw Error("Missing opening paragraph");
	const position = () => text.evaluate((el) => [el.scrollLeft, el.scrollTop]);
	const initial = await position();
	await page.mouse.move(box.x + 8, box.y + 15);
	await page.mouse.down();
	await page.mouse.move(box.x + 154, box.y + 15, { steps: 8 });
	await page.mouse.up();
	expect(await page.evaluate(() => window.getSelection()?.isCollapsed)).toBe(
		false,
	);
	expect(await position()).toEqual(initial);
	await expect(page.locator(".volume")).toHaveAttribute("data-quiet", "false");
});

test("a horizontal swipe in Pages moves exactly one page", async ({
	page,
	browserName,
}) => {
	test.skip(
		browserName !== "chromium",
		"Native touch gestures use Chromium's input driver",
	);
	const text = page.locator(".volume-text");
	await page.getByRole("button", { name: "Reading preferences" }).click();
	await page.getByRole("button", { name: "Layout", exact: true }).click();
	await page.getByRole("button", { name: "Pages", exact: true }).click();
	await page.getByRole("button", { name: "Close preferences" }).click();
	await expect(text).toHaveAttribute("data-mode", "page");
	const cdp = await page.context().newCDPSession(page);
	const { width, height } = page.viewportSize()!;
	const at = (fraction: number) => [
		{ x: Math.round(fraction * width), y: Math.round(height / 2) },
	];
	await cdp.send("Input.dispatchTouchEvent", {
		type: "touchStart",
		touchPoints: at(0.85),
	});
	for (const fraction of [0.75, 0.55, 0.35, 0.15])
		await cdp.send("Input.dispatchTouchEvent", {
			type: "touchMove",
			touchPoints: at(fraction),
		});
	await cdp.send("Input.dispatchTouchEvent", {
		type: "touchEnd",
		touchPoints: [],
	});
	const pages = () =>
		text.evaluate((el) =>
			Math.round(
				el.scrollLeft /
					(el.clientWidth + parseFloat(getComputedStyle(el).columnGap)),
			),
		);
	await expect.poll(pages).toBe(1);
	await page.touchscreen.tap(width * 0.06, height / 2);
	await expect.poll(pages).toBe(0);
	await expect(page.locator(".volume")).toHaveAttribute("data-quiet", "false");
});

test("a handle drag that briefly collapses a selection never becomes a swipe", async ({
	page,
}) => {
	await page.locator(".aa-trigger").click();
	await page.getByRole("button", { name: "Layout", exact: true }).click();
	await page.getByRole("button", { name: "Pages", exact: true }).click();
	await page.getByRole("button", { name: "Close preferences" }).click();
	const text = page.locator(".volume-text");
	await expect(text).toHaveAttribute("data-mode", "page");
	const left = await text.evaluate((el) => el.scrollLeft);
	await text.evaluate((el) => {
		const p = el.querySelector("p[data-volume]")!;
		const fire = (name: string, x: number) =>
			p.dispatchEvent(
				new PointerEvent(name, {
					bubbles: true,
					button: 0,
					pointerId: 5,
					pointerType: "touch",
					isPrimary: true,
					clientX: x,
					clientY: 235,
				}),
			);
		fire("pointerdown", 270);
		const sel = window.getSelection()!;
		sel.selectAllChildren(p);
		document.dispatchEvent(new Event("selectionchange"));
		sel.collapseToEnd();
		fire("pointerup", 40);
	});
	expect(await text.evaluate((el) => el.scrollLeft)).toBe(left);
	await expect(page.locator(".volume-name")).toBeVisible();
});

test("desktop whitespace cannot select a nearby word or clear selected passage tools", async ({
	page,
}) => {
	test.skip(page.viewportSize()!.width < 900, "Desktop mouse selection");
	const points = await page.locator('[data-volume="0"]').evaluate((p) => {
		const range = document.createRange();
		range.selectNodeContents(p);
		const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
		const first = rects[0]!;
		const last = rects[rects.length - 1]!;
		return {
			x: first.left + 3,
			y: first.top + first.height / 2,
			blank: last.right + 12,
			row: last.top + last.height / 2,
		};
	});
	const tools = page.getByRole("group", { name: "Selected text" });
	await page.mouse.move(points.blank, points.row);
	await page.mouse.down();
	await page.mouse.move(points.x + 18, points.y, { steps: 5 });
	await page.mouse.up();
	await expect(tools).toHaveCount(0);
	expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("");
	await page.mouse.move(points.x, points.y);
	await page.mouse.down();
	await page.mouse.move(points.x + 135, points.y, { steps: 6 });
	await page.mouse.up();
	await expect(tools).toBeVisible();
	const selected = await page.evaluate(() => window.getSelection()?.toString());
	await page.mouse.click(12, points.row);
	await expect(tools).toBeVisible();
	expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
		selected,
	);
});
