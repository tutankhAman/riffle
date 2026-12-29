import { nextStory } from "./navigation";
import { test, expect } from "@playwright/test";

test("likes and saves are independent across Greene stories", async ({
	page,
}) => {
	await page.goto("/discover/capone");
	const like = page.getByRole("button", { name: "Like idea" });
	const save = page.getByRole("button", { name: "Save idea" });
	await like.click();
	await save.click();
	await page.getByRole("link", { name: "Follow the money" }).click();
	await expect(page.getByText("Capone gave him $5,000.")).toBeVisible();
	await expect(page.getByText(/Source text unavailable/)).toBeVisible();
	await page.goBack();
	await nextStory(page);
	await expect(
		page.getByRole("link", { name: "Meet the passengers" }),
	).toBeVisible();
	await nextStory(page);
	await expect(like).toHaveAttribute("aria-pressed", "false");
	await expect(save).toHaveAttribute("aria-pressed", "false");
	await like.click();
	await expect(like).toHaveAttribute("aria-pressed", "true");
	await page.getByRole("link", { name: "Watch the trick" }).click();
	await expect(page.getByText("The critic moved.")).toBeVisible();
	await page.goBack();
	await nextStory(page);
	await page.getByRole("link", { name: "Step inside the party" }).click();
	await expect(page.getByText(/Fouquet meant/)).toBeVisible();
});

test("quote is located in its chapter", async ({ page }) => {
	await page.goto("/discover/bell");
	await page.getByRole("button", { name: "Skip tour", exact: true }).click();
	const quote = await page.getByRole("heading", { level: 1 }).innerText();
	await page.getByRole("link", { name: "Open the ledger" }).click();
	await expect(page.locator("mark")).toHaveText(quote);
	await expect(page.locator("section p")).toHaveCount(5);
});

test("wheel paging silences the old card, and Back restores the active action", async ({
	page,
}) => {
	await page.goto("/");
	await page.getByRole("button", { name: "Listen" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
	const player = await page.locator("audio").elementHandle();
	await page.locator(".rail").hover();
	await page.mouse.wheel(0, 720);
	await expect(page).toHaveURL(/discover\/tide$/);
	expect(
		await player?.evaluate((el) => el instanceof HTMLAudioElement && el.paused),
	).toBe(true);
	await expect(page.locator("audio")).toHaveCount(1);
	await expect(page.locator("audio")).toHaveJSProperty("paused", true);
	await expect(page.locator("audio")).not.toHaveAttribute("src", "/crow.wav");
	await page.keyboard.press("ArrowRight");
	await expect(page).toHaveURL(/read\/tide$/);
	await page.goBack();
	await expect(
		page.getByRole("link", { name: "Follow the tide" }),
	).toBeFocused();
});

test("prepared stories survive a failed page and an unavailable illustration", async ({
	page,
}) => {
	await page.route("**/fixtures/next.json", (route) => route.abort(), {
		times: 1,
	});
	await page.route("**/bell.svg", (route) => route.abort());
	await page.goto("/discover/bell");
	await expect(page.getByRole("button", { name: "Retry feed" })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Retry artwork" }),
	).toBeVisible();
	await page.unroute("**/bell.svg");
	await page.getByRole("button", { name: "Retry artwork" }).click();
	await expect(page.getByRole("button", { name: "Retry artwork" })).toHaveCount(
		0,
	);
	await nextStory(page);
	await expect(page.getByLabel("Next story")).toBeDisabled();
	await page.getByRole("button", { name: "Retry feed" }).click();
	await expect(page.getByLabel("Next story")).toBeEnabled();
	await nextStory(page);
	await expect(
		page.getByRole("link", { name: "Meet the passengers" }),
	).toBeVisible();
});

test("vertical swipes snap once without expanding, then only a left swipe opens offline", async ({
	page,
}, info) => {
	await page.goto("/");
	await page.getByRole("button", { name: "Skip tour", exact: true }).click();
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	const cdp = await page.context().newCDPSession(page);
	async function swipe(x: number, y: number, dx: number, dy: number) {
		if (info.project.name === "phone") {
			await cdp.send("Input.dispatchTouchEvent", {
				type: "touchStart",
				touchPoints: [{ x, y }],
			});
			for (let i = 1; i <= 10; i++)
				await cdp.send("Input.dispatchTouchEvent", {
					type: "touchMove",
					touchPoints: [{ x: x + (dx * i) / 10, y: y + (dy * i) / 10 }],
				});
			await cdp.send("Input.dispatchTouchEvent", {
				type: "touchEnd",
				touchPoints: [],
			});
		} else {
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x + dx, y + dy, { steps: 10 });
			await page.mouse.up();
		}
	}
	// Start in the gap beside the card, clear of the linked book cover.
	const x = info.project.name === "phone" ? 120 : 580;
	await swipe(x, 210, 19, 4);
	await expect(page).toHaveURL(/\/$/);
	for (const id of ["tide", "bell", "capone", "station", "david", "party"]) {
		await swipe(x, 590, 45, -450);
		await expect(page).toHaveURL(new RegExp("discover/" + id + "$"));
		await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
		expect(await page.locator(".card").count()).toBeLessThanOrEqual(3);
	}
	await expect(page.getByLabel("Next story")).toBeDisabled();
	await page.context().setOffline(true);
	await swipe(x, 210, 150, 6);
	await expect(page).toHaveURL(/discover\/party$/);
	await swipe(x + 150, 210, -150, 6);
	await expect(page).toHaveURL(/read\/party$/);
	await expect(page.getByText(/Fouquet meant/)).toBeVisible();
});

test("discovery walkthrough", async ({ page }, info) => {
	await page.goto("/");
	await page.getByRole("button", { name: "Listen" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
	await page.getByRole("button", { name: "Like idea" }).click();
	await page.getByRole("button", { name: "Save idea" }).click();
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({ path: info.outputPath("active.png") });
	await page.locator(".rail").hover();
	await page.mouse.wheel(0, 680);
	await expect(page).toHaveURL(/discover\/tide$/);
	await expect(page.locator("audio")).toHaveCount(1);
	await expect(page.locator("audio")).toHaveJSProperty("paused", true);
	await expect(page.locator("audio")).not.toHaveAttribute("src", "/crow.wav");
	await page.locator(".rail").hover();
	await page.mouse.wheel(0, 680);
	await expect(page).toHaveURL(/discover\/bell$/);
	await page.screenshot({ path: info.outputPath("quote.png") });
	await page.getByRole("link", { name: "Open the ledger" }).click();
	await expect(page.locator("mark")).toBeVisible();
	await page.goBack();
	await nextStory(page);
	await page.getByRole("link", { name: "Follow the money" }).click();
	await expect(page.getByText("Capone gave him $5,000.")).toBeVisible();
});
test("a delayed page leaves its predecessor usable", async ({ page }) => {
	const gate = Promise.withResolvers<void>();
	await page.route("**/fixtures/next.json", async (route) => {
		await gate.promise;
		await route.continue();
	});
	await page.goto("/discover/capone", { waitUntil: "domcontentloaded" });
	try {
		await expect(page.getByText(/Loading…/)).toBeVisible();
		await expect(page.getByLabel("Next story")).toBeDisabled();
		await page.getByRole("button", { name: "Save idea" }).click();
		await expect(
			page.getByRole("button", { name: "Save idea" }),
		).toHaveAttribute("aria-pressed", "true");
	} finally {
		gate.resolve();
	}
	await expect(page.getByLabel("Next story")).toBeEnabled();
	await expect(
		page.getByRole("link", { name: "Follow the money" }),
	).toBeVisible();
});

test("book details follow the active story when there is room", async ({
	page,
}, testInfo) => {
	await page.goto("/discover/crow");
	const details = page.locator('[data-active="true"] .book-details');
	const row = page.locator('[data-active="true"] .copy .book');
	if (testInfo.project.name === "phone") {
		await expect(row).toBeVisible();
		await expect(details).toHaveCount(0);
		return;
	}
	await expect(details).toBeVisible();
	await expect(row).toBeHidden();
	await expect(details.getByRole("link")).toHaveAttribute("href", "/book/crow");
	await expect(details.locator("strong")).toHaveText(
		"The Crow and the Pitcher",
	);
	await expect(details.locator("img")).toHaveAttribute("src", "/crow.svg");
	await expect(details).toContainText("Aesop");
	await expect(details).toContainText("Fable");
	await expect(details.locator("p")).toContainText("pebbles");
	await nextStory(page);
	await expect(details.locator("strong")).toContainText("A Field Guide");
	await expect(details.locator("p")).toContainText("shoe");
	await page.setViewportSize({ width: 1100, height: 900 });
	await expect(details).toBeVisible();
	await expect(page.locator(".discover-aside")).toBeVisible();
	await page.setViewportSize({ width: 900, height: 900 });
	await expect(details).toBeHidden();
	await expect(row).toBeVisible();
});

test("Discover keeps navigation centered and actions at the card edge", async ({
	page,
}, info) => {
	await page.goto("/discover/crow");
	const slide = page.locator('[data-active="true"]');
	const aside = slide.locator(".discover-aside");
	const card = slide.locator(".card");
	const save = page.getByRole("button", { name: "Save idea" });
	await expect(save).toBeVisible();
	await expect(page.locator(".pager")).not.toContainText(/\d/);
	if (info.project.name === "phone") {
		await expect(aside).toBeHidden();
		await expect(card.getByLabel("Save idea")).toBeVisible();
		await expect(card.getByRole("button", { name: "Listen" })).toBeVisible();
		return;
	}
	await expect(aside).toBeVisible();
	const bounds = await card.boundingBox();
	const nav = await page.locator(".pager").boundingBox();
	const actions = await slide.locator(".desktop-actions").boundingBox();
	if (!bounds || !nav || !actions) throw Error("Missing desktop controls");
	expect(actions.x).toBeGreaterThan(bounds.x + bounds.width);
	expect(actions.x).toBeCloseTo(nav.x, 0);
	expect(actions.y + actions.height).toBeCloseTo(bounds.y + bounds.height, 0);
	expect(nav.y + nav.height / 2).toBeCloseTo(bounds.y + bounds.height / 2, 0);
	await save.click();
	await expect(
		aside.getByText("Saved ideas").locator("..").locator("dd"),
	).toHaveText("1");
	const stats = aside.locator(".reading-stats");
	await expect(stats.locator("dd")).toHaveText(["0", "0", "1"]);
	for (const text of ["Minutes read today", "Day streak", "Saved ideas"]) {
		const label = stats.getByText(text);
		await expect(label).toHaveCSS("opacity", "0");
		await label.locator("..").hover();
		await expect(label).toHaveCSS("opacity", "1");
	}
	await page.emulateMedia({ reducedMotion: "reduce" });
	await aside.getByRole("button", { name: /Jump to The Lightkeeper/ }).click();
	await expect(page).toHaveURL(/discover\/bell$/);
	await expect(aside).toBeVisible();
	expect(
		await aside.evaluate((el) => el.getAnimations({ subtree: true }).length),
	).toBe(0);
});

test("Up next covers rise and fan out independently after a scroll", async ({
	page,
}, info) => {
	test.skip(info.project.name === "phone", "Desktop preview");
	await page.goto("/discover/crow");
	// Freeze the incoming covers so the motion check is independent of frame rate.
	await page.addStyleTag({
		content:
			".upcoming-books button { animation-play-state: paused !important }",
	});
	await page.locator(".rail").hover();
	await page.mouse.wheel(0, 720);
	await expect(page).toHaveURL(/discover\/tide$/);
	const covers = page.locator(".upcoming-books button");
	await expect(covers).toHaveCount(3);
	const frames = await covers.evaluateAll((buttons) => {
		return [0, 235, 600].map((time) => {
			for (const button of buttons) {
				for (const animation of button.getAnimations())
					animation.currentTime = time;
			}
			return buttons.map((button) => {
				const box = button.getBoundingClientRect();
				return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
			});
		});
	});
	const [start, middle, end] = frames;
	if (!start || !middle || !end) throw Error("Missing frames");
	expect(Math.abs(start[2]!.x - start[0]!.x)).toBeLessThan(5);
	expect(middle[1]!.y).toBeLessThan(end[1]!.y - 8);
	expect(middle[1]!.y).toBeLessThan(middle[2]!.y);
	expect(end[2]!.x - end[0]!.x).toBeGreaterThan(60);
});

test("Discover switches both panels and sidebar without changing stories", async ({
	page,
}, info) => {
	await page.goto("/discover/crow");
	const views = page.getByRole("group", { name: "Discover layout" });
	if (info.project.name === "phone") {
		await expect(views).toHaveCount(0);
		return;
	}
	const zen = views.getByRole("button", { name: "Zen" });
	const detailed = views.getByRole("button", { name: "Detailed" });
	const sidebar = page.getByLabel("Sidebar", { exact: true });
	const left = page.locator('[data-active="true"] .book-details');
	const right = page.locator(".discover-aside");
	await expect(detailed).toHaveAttribute("aria-pressed", "true");
	// The card ends above the viewport to expose the next story. Its
	// side panels must travel through that gap before they are clipped.
	for (const panel of [left, right]) {
		await expect(panel).toBeVisible();
		expect(
			await panel.evaluate(
				(el) =>
					el.parentElement!.getBoundingClientRect().bottom >= innerHeight - 1,
			),
		).toBe(true);
	}
	await zen.click();
	await expect(sidebar).toHaveAttribute("data-compact", "true");
	await expect(left).toBeHidden();
	await expect(right).toBeHidden();
	for (const panel of [left, right]) {
		expect(
			await panel.evaluate(
				(el) => el.getBoundingClientRect().top > innerHeight,
			),
		).toBe(true);
	}
	await expect(page.getByLabel("Save idea")).toBeVisible();
	await expect(page).toHaveURL(/discover\/crow$/);
	await page.reload();
	await expect(zen).toHaveAttribute("aria-pressed", "true");
	await expect(left).toBeHidden();
	await page.emulateMedia({ reducedMotion: "reduce" });
	await detailed.click();
	await expect(sidebar).toHaveAttribute("data-compact", "false");
	await expect(left).toBeVisible();
	await expect(right).toBeVisible();
	expect(await left.evaluate((el) => el.getAnimations().length)).toBe(0);
	await page.getByLabel("Collapse sidebar").click();
	await expect(zen).toHaveAttribute("aria-pressed", "true");
	await page.getByRole("button", { name: "Search books" }).click();
	await expect(page.getByRole("searchbox")).toBeFocused();
	await expect(detailed).toHaveAttribute("aria-pressed", "true");
});

test("mode changes leave the previous story and neighboring details still", async ({
	page,
}, info) => {
	test.skip(info.project.name === "phone", "Desktop layout switch");
	await page.goto("/discover/crow");
	await nextStory(page);
	await expect(page).toHaveURL(/discover\/tide$/);
	const active = page.locator('.slide[data-active="true"]');
	await expect(active.locator(".book-details")).toBeVisible();
	await expect(
		page.locator(".slide[data-active=false] .book-details"),
	).toHaveCount(2);
	for (const mode of ["Zen", "Detailed"]) {
		await page.getByRole("button", { name: mode, exact: true }).click();
		const result = await active.evaluate((slide) => {
			const previous = slide.previousElementSibling!;
			const transitions = (el: Element) =>
				el.getAnimations().filter((a) => a instanceof CSSTransition).length;
			return {
				current: transitions(slide.querySelector(".book-details")!),
				previous: transitions(previous.querySelector(".card")!),
				neighbors: Array.from(
					document.querySelectorAll(
						'.slide[data-active="false"] .book-details',
					),
					transitions,
				),
				clipBottom: previous
					.querySelector(".book-margin")!
					.getBoundingClientRect().bottom,
			};
		});
		expect(result.current).toBeGreaterThan(0);
		expect(result.previous).toBe(0);
		expect(result.neighbors).toEqual([0, 0]);
		expect(result.clipBottom).toBeLessThanOrEqual(1);
		await active.evaluate(async (slide) => {
			await Promise.all(
				slide
					.getAnimations({ subtree: true })
					.map((animation) => animation.finished),
			);
		});
	}
});

test("mobile Discover floats navigation over a stable full-height card", async ({
	page,
}, info) => {
	test.skip(info.project.name !== "phone", "Mobile navigation");
	await page.setViewportSize({ width: 401, height: 894 });
	await page.goto("/discover/crow");
	const rail = page.locator(".rail");
	const active = rail.locator('[data-active="true"]');
	const nav = page.locator(".mobile-pill");
	const brand = page.locator(".mobile-brand");
	await expect(nav).toBeInViewport();
	const card = active.locator(".card");
	await expect(card).toBeInViewport({ ratio: 1 });
	const initial = await card.boundingBox();
	expect(initial?.y).toBeCloseTo(10, 0);
	expect(initial?.height).toBeCloseTo(874, 0);
	const bar = await nav.boundingBox();
	expect(bar!.y).toBeLessThan(initial!.y + initial!.height);
	await rail.hover();
	await page.mouse.wheel(0, 720);
	await expect(page).toHaveURL(/discover\/tide$/);
	await expect(brand).toBeHidden();
	await expect(nav).toBeHidden();
	await expect.poll(() => card.boundingBox()).toEqual(initial);
	await expect(active.locator(".continue")).toBeInViewport({ ratio: 1 });
	await page.mouse.wheel(0, -720);
	await expect(page).toHaveURL(/discover\/crow$/);
	await expect(brand).toBeInViewport();
	await expect(nav).toBeInViewport();
	await expect.poll(() => card.boundingBox()).toEqual(initial);
	const actions = await active.locator(".continue").boundingBox();
	expect(actions!.y + actions!.height).toBeLessThan(bar!.y);
});
