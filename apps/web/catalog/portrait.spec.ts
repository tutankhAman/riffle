import { expect, test, type Locator } from "@playwright/test";

async function bounds(locator: Locator) {
	await expect(locator).toBeVisible();
	return locator.evaluate((el) => {
		const { left, top, bottom, width, height } = el.getBoundingClientRect();
		return { left, top, bottom, width, height };
	});
}

async function checkAction(action: Locator) {
	await expect(action).toBeInViewport({ ratio: 0.995 });
	// Intersection alone misses a fixed toolbar covering the link.
	const unobstructed = await action.evaluate((link) => {
		const rect = link.getBoundingClientRect();
		const x = rect.left + rect.width / 2;
		return [rect.top + 2, rect.bottom - 2].every((y) =>
			link.contains(document.elementFromPoint(x, y)),
		);
	});
	expect(unobstructed, "Link must be usable without scrolling").toBe(true);
}

test("portrait feed shows a preview and advances exactly one card per wheel gesture", async ({
	page,
}, info) => {
	const phone = info.project.name === "phone";
	const rail = page.locator(".rail");
	const active = rail.locator('.slide[data-active="true"]');
	const card = active.locator(".card");
	const next = rail.locator('.slide[data-active="true"] + .slide .card');
	await page.goto("/");
	await expect(card.locator("h1")).toBeVisible();
	await page.evaluate(() => document.fonts.ready.then(() => true));
	await expect(card).toHaveCSS("color-scheme", "light");
	await expect(page.locator("header")).toHaveCSS(
		"background-color",
		"rgb(255, 253, 246)",
	);
	await expect(card.locator(".setup")).toHaveCSS("font-weight", "350");
	await expect(card.locator(".setup")).toHaveCSS("font-family", /Newsreader/);
	await expect(card.locator(".byline, .time")).toHaveCount(0);
	await expect(
		card.locator(".continue").getByRole("button", { name: "Like book" }),
	).toBeVisible();
	await expect(
		card.locator(".continue").getByRole("button", { name: "Save idea" }),
	).toBeVisible();

	async function checkLayout() {
		const poster = card.locator(".art .print.panel");
		await expect(poster).toBeVisible();
		await expect
			.poll(() =>
				poster.evaluate(
					(img) =>
						img instanceof SVGElement ||
						(img instanceof HTMLImageElement &&
							img.complete &&
							img.naturalWidth > 0),
				),
			)
			.toBe(true);
		const setup = card.locator(".setup");
		await expect(setup).toHaveText(/\S/);
		await expect(setup).toBeInViewport({ ratio: 0.995 });
		expect(
			await setup.evaluate((intro) => {
				const heading = intro.closest(".card")?.querySelector("h1");
				return Boolean(
					heading &&
						intro.compareDocumentPosition(heading) &
							Node.DOCUMENT_POSITION_FOLLOWING,
				);
			}),
		).toBe(true);
		const intro = await bounds(setup);
		const heading = await bounds(card.locator("h1"));
		expect(intro.bottom).toBeLessThanOrEqual(heading.top + 1);
		await checkAction(card.locator("a.primary"));
		await checkAction(card.locator("a.book"));
		const cover = card.locator(".book img");
		await expect(cover).toBeVisible();
		expect(await cover.getAttribute("src")).not.toBe(
			await poster.getAttribute("src"),
		);
		await expect
			.poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth))
			.toBeGreaterThan(0);

		const slide = await bounds(active);
		const current = await bounds(card);
		const centerOffset =
			current.left + current.width / 2 - (slide.left + slide.width / 2);
		expect(Math.abs(centerOffset)).toBeLessThanOrEqual(3);
		expect(Math.abs(current.width / current.height - 9 / 16)).toBeLessThan(
			phone ? 0.14 : 0.06,
		);

		// The preview is inert. Measure it in place without scrolling it into view.
		const preview = await bounds(next);
		const clip = await bounds(rail);
		const nav = await bounds(page.locator("nav"));
		const lowerEdge = Math.min(
			clip.bottom,
			phone ? nav.top : page.viewportSize()!.height,
		);
		expect(preview.top).toBeGreaterThanOrEqual(current.bottom - 1);
		expect(lowerEdge - preview.top).toBeGreaterThanOrEqual(8);
		await expect(next).toBeInViewport();
	}

	await checkLayout();
	const nextLink = await next.locator("a.primary").getAttribute("href");
	expect(nextLink).toMatch(/^#\/read\//);
	await rail.hover();
	await page.mouse.wheel(0, 720);
	await expect(card.locator("a.primary")).toHaveAttribute("href", nextLink!);
	await checkLayout();
});

test("a tall tablet keeps both navigation buttons on screen", async ({
	page,
}) => {
	await page.setViewportSize({ width: 800, height: 1600 });
	await page.goto("/");
	await checkAction(page.getByRole("button", { name: "Next story" }));
	await checkAction(page.getByRole("button", { name: "Previous story" }));
});

test("a failed illustration leaves the book cover intact", async ({ page }) => {
	await page.route("**/*.webp", (route) => route.abort());
	await page.goto("/");
	const active = page.locator('.slide[data-active="true"]');
	await expect(active.locator(".art svg.print.panel")).toBeVisible();
	await expect(active.locator(".book img")).toBeVisible();
});

test("a failed book cover leaves the illustration intact", async ({ page }) => {
	await page.route("**/*.jpg", (route) => route.abort());
	await page.goto("/");
	const active = page.locator('.slide[data-active="true"]');
	await expect(active.locator(".art img.print.panel")).toBeVisible();
	await expect(active.locator(".book svg.print.thumbnail")).toBeVisible();
});
