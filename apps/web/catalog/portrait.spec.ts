import { expect, type Locator, test } from "@playwright/test";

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

test("portrait feed fits the viewport and a short wheel scroll advances one card", async ({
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
	await expect(page.locator(".mobile-brand")).toHaveCount(phone ? 1 : 0);
	await expect(page.locator(phone ? ".mobile-pill" : ".sidebar")).toBeVisible();
	await expect(card.locator(".setup")).toHaveCSS("font-weight", "350");
	await expect(card.locator(".setup")).toHaveCSS("font-family", /Newsreader/);
	await expect(card.locator(".byline, .time")).toHaveCount(0);
	await expect(active.getByRole("button", { name: "Like idea" })).toBeVisible();
	await expect(active.getByRole("button", { name: "Save idea" })).toBeVisible();

	async function checkLayout() {
		const poster = card.locator(".art img.print.panel");
		await expect(poster).toBeVisible();
		await expect
			.poll(() =>
				poster.evaluate(
					(img) =>
						img instanceof HTMLImageElement &&
						img.complete &&
						img.naturalWidth > 0,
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
		await checkAction(active.locator('a[href^="/book/"]:visible'));
		const cover = active.locator('a[href^="/book/"]:visible img');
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

		if (phone) {
			const nav = page.locator(".mobile-pill");
			expect(current.height).toBeCloseTo(clip.height - 20, 0);
			if (await nav.isVisible()) {
				const bar = await bounds(nav);
				expect(current.bottom).toBeGreaterThan(bar.top);
				expect((await bounds(card.locator(".continue"))).bottom).toBeLessThan(
					bar.top,
				);
			}
			expect(preview.top).toBeGreaterThanOrEqual(clip.bottom - 1);
			return;
		}
		expect(preview.top).toBeGreaterThanOrEqual(current.bottom - 1);
		expect(clip.bottom - preview.top).toBeGreaterThanOrEqual(8);
		await expect(next).toBeInViewport();
	}

	await checkLayout();
	const nextLink = await next.locator("a.primary").getAttribute("href");
	expect(nextLink).toMatch(/^\/read\//);
	await rail.hover();
	await page.mouse.wheel(0, 720);
	await expect(card.locator("a.primary")).toHaveAttribute("href", nextLink!);
	await checkLayout();
});

test("a fast wheel fling crosses multiple stories, snaps and reverses", async ({
	page,
}) => {
	const firstPage = page.waitForResponse("**/v1/feed");
	await page.goto("/");
	const { cards }: { cards: { id: string }[] } = await (await firstPage).json();
	const rail = page.locator(".rail");
	const active = rail.locator('.slide[data-active="true"]');
	const link = active.locator("a.primary");
	const first = "/read/" + cards[0]!.id;
	await expect(link).toHaveAttribute("href", first);
	await page.evaluate(() => document.fonts.ready);
	const distance = Math.round((await bounds(active)).height * 2.85);
	async function checkSnap() {
		await expect(active).toHaveCount(1);
		await expect
			.poll(() =>
				active.evaluate((slide) =>
					Math.abs(
						slide.getBoundingClientRect().top -
							slide.parentElement!.getBoundingClientRect().top,
					),
				),
			)
			.toBeLessThanOrEqual(1);
	}

	await rail.hover();
	await page.mouse.wheel(0, distance);
	// Let native momentum choose the destination, but a fling must clear the adjacent story.
	const links = cards.map(({ id }) => "/read/" + id);
	await expect
		.poll(async () => links.indexOf((await link.getAttribute("href")) ?? ""))
		.toBeGreaterThanOrEqual(2);
	await checkSnap();
	const landed = await link.getAttribute("href");
	await expect(page).toHaveURL(
		new RegExp(landed!.replace("/read/", "/discover/") + "$"),
	);

	await page.mouse.wheel(0, -distance * 2);
	await expect(link).toHaveAttribute("href", first);
	await checkSnap();
	await expect(page.getByLabel("Previous story")).toBeDisabled();
});

test("a tall tablet uses the bottom pill without scroll buttons", async ({
	page,
}) => {
	await page.setViewportSize({ width: 800, height: 1600 });
	await page.goto("/");
	await checkAction(
		page.locator(".mobile-pill").getByRole("link", { name: "Profile" }),
	);
	await expect(page.locator(".pager .circle:visible")).toHaveCount(0);
});

test("a failed classic illustration leaves the book cover intact", async ({
	page,
}) => {
	await page.route(/\/assets\/reader-.+\.avif$/, (route) => route.abort());
	await page.route(/\/assets\/[a-f0-9]{64}-[\w-]+\.webp$/, (route) =>
		route.abort(),
	);
	await page.goto("/");
	const active = page.locator('.slide[data-active="true"]');
	await expect(active.locator(".art svg.print.panel")).toBeVisible();
	await expect(active.locator('a[href^="/book/"]:visible img')).toBeVisible();
});

test("a failed classic book cover leaves the illustration intact", async ({
	page,
}) => {
	await page.route(/\/assets\/reader-.+\.webp$/, (route) => route.abort());
	await page.route(/\/art\/[a-f0-9]{64}\.jpg$/, (route) => route.abort());
	await page.goto("/");
	const active = page.locator('.slide[data-active="true"]');
	await expect(active.locator(".art img.print.panel")).toBeVisible();
	await expect(
		active.locator('a[href^="/book/"]:visible svg.print.thumbnail'),
	).toBeVisible();
});

test("each cover themes the active question and its reading action together", async ({
	page,
}) => {
	const response = page.waitForResponse("**/v1/directory");
	await page.goto("/");
	const directory: { items: { id: string }[] }[] = await (
		await response
	).json();
	const colors = new Set<string>();
	for (const book of directory) {
		const id = book.items[0]!.id;
		await page.goto("/discover/" + id);
		const card = page.locator('[data-active="true"] .card');
		const action = card.locator('a[href="/read/' + id + '"]');
		await expect(action).toBeVisible();
		const fill = await action.evaluate(
			(node) => getComputedStyle(node).backgroundColor,
		);
		await expect(card.locator("h1")).toHaveCSS("color", fill);
		await expect(action).not.toHaveCSS("color", fill);
		colors.add(fill);
	}
	expect(colors.size).toBe(directory.length);
});

test("a premature scrollend does not activate the card passed during momentum", async ({
	page,
}) => {
	await page.goto("/");
	const rail = page.locator(".rail");
	await expect(rail.locator(".slide").first()).toBeVisible();
	const target = await rail.evaluate(async (node) => {
		const slides = Array.from(node.children) as HTMLElement[];
		// WebKit can end the wheel phase before starting the native snap animation.
		node.dispatchEvent(
			new WheelEvent("wheel", { deltaY: 1500, bubbles: true }),
		);
		node.scrollTop = slides[1]!.offsetTop;
		node.dispatchEvent(new Event("scrollend"));
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
		const skipped = slides[1]!.dataset.active === "true";
		node.scrollTop = slides[2]!.offsetTop;
		node.dispatchEvent(new Event("scrollend"));
		return skipped;
	});
	expect(target).toBe(false);
	await expect(rail.locator(":scope > :nth-child(3)")).toHaveAttribute(
		"data-active",
		"true",
	);
});

test("PageDown from a focused link keeps the visible story interactive", async ({
	page,
}) => {
	await page.goto("/");
	const rail = page.locator(".rail");
	const active = rail.locator('[data-active="true"]');
	const next = await rail
		.locator('[data-active="true"] + .slide a.primary')
		.getAttribute("href");
	await active.locator("a.primary").press("PageDown");
	await expect(active.locator("a.primary")).toHaveAttribute("href", next!);
	await expect(active.locator("a.primary")).toBeInViewport();
});
