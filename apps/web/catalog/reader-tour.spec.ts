import { defaults, styleKey } from "../src/reader/readingStyles";
import { expect, test } from "@playwright/test";
import { withReader } from "./reader-session";
const book = "/volume/pride-and-prejudice-v1-1/0";
test("skipping the account tour syncs after signup", async ({
	page,
	baseURL,
}) => {
	const password = crypto.randomUUID();
	await page.goto("/login");
	await page.getByRole("button", { name: "Sign up", exact: true }).click();
	for (const [label, value] of Object.entries({
		Name: "Mira Patel",
		Email: crypto.randomUUID() + "@example.com",
		Password: password,
		"Confirm password": password,
	}))
		await page.getByLabel(label, { exact: true }).fill(value);
	await page.getByRole("button", { name: "Create account" }).click();
	try {
		await page.getByRole("button", { name: "Skip", exact: true }).click();
		await expect(page.getByText("Synced", { exact: true })).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Take the tour" }),
		).toBeVisible();
		const synced = page.waitForResponse(
			(r) =>
				r.url().includes("/me/events") &&
				r.ok() &&
				!!r.request().postData()?.includes("accountTour"),
		);
		await page.getByRole("button", { name: "Skip tour" }).click();
		await synced;
		await page.reload();
		await expect(
			page.getByRole("heading", { name: "Profile", exact: true }),
		).toBeVisible();
		await expect(page.locator(".account-tour-intro")).toHaveCount(0);
		await expect(page.locator(".walkthrough")).toHaveCount(0);
	} finally {
		await page.request.post("/api/auth/delete-user", {
			headers: { origin: new URL(baseURL!).origin },
			data: { password },
		});
	}
});
test("guest dismissal is separate from a signed-in reader", async ({
	page,
	baseURL,
}) => {
	await page.goto(book);
	await page.getByRole("button", { name: "Skip tour" }).click();
	await page.reload();
	await expect(page.locator(".volume-text")).toBeVisible();
	await expect(page.locator(".walkthrough")).toHaveCount(0);
	await withReader(page, baseURL, async () => {
		await page.getByRole("button", { name: "Take the tour" }).click();
		await expect(page.locator('[data-account-step="library"]')).toBeVisible();
		await page.goto(book);
		await expect(page.locator(".volume-text")).toBeVisible();
		await expect(page.locator(".walkthrough")).toHaveCount(0);
	});
});
test("an account tour follows navigation and remembers the next destination", async ({
	page,
	baseURL,
}, info) => {
	await withReader(page, baseURL, async () => {
		const record = async (name: string) => {
			if (process.env.RIFFLE_RECORD)
				await page.screenshot({ path: info.outputPath(name + ".png") });
		};
		const start = page.getByRole("button", { name: "Take the tour" });
		await expect(start).toBeVisible();
		await page.evaluate(() => document.fonts.ready);
		await record("welcome");
		await start.click();
		const targets = ["library", "for-you", "profile", "friends", "discover"];
		for (const [i, target] of targets.entries()) {
			const tip = page.locator(`[data-account-step="${target}"]`);
			await expect(tip).toContainText(`Step ${i + 1} of 5`);
			await expect(tip).toBeInViewport({ ratio: 0.99 });
			if (target === "friends") {
				const selector =
					page.viewportSize()!.width < 960
						? ".circle-panel .circle-main"
						: ".sidebar a[href='/friends']";
				await expect(page.locator(selector)).toHaveClass(/account-tour-target/);
			}
			await record(target);
			const link = page.locator(".account-tour-target");
			await expect(link).toHaveAttribute("href", new RegExp("^/" + target));
			const synced = page.waitForResponse(
				(r) =>
					r.url().includes("/me/events") &&
					r.ok() &&
					!!r
						.request()
						.postData()
						?.includes(`"accountTour":${[2, 3, 4, 6, 7][i]}`),
			);
			await link.click();
			await expect(page.locator(`[data-page="${target}"]`)).toBeVisible();
			await synced;
			if (i === 0) await page.reload();
		}
		await page.reload();
		await expect(page.locator('[data-active="true"] .card')).toBeVisible();
		await expect(
			page.locator(".account-tour-intro,.walkthrough,.guest-invite"),
		).toHaveCount(0);
	});
});
test("Discover remembers actions across reloads", async ({ page }) => {
	await page.clock.install();
	await page.goto("/discover");
	await page.getByRole("button", { name: "Show me around" }).click();
	const hint = page.locator(".walkthrough");
	await expect(hint).toContainText(
		page.viewportSize()!.width < 600 ? "Swipe up" : "Scroll",
	);
	await page.clock.fastForward(10000);
	await expect(hint).toContainText("Step 1 of 4");
	await page.keyboard.press("ArrowDown");
	await expect(hint).toHaveAttribute("data-hint", "open");
	await page.reload();
	await expect(hint).toHaveAttribute("data-hint", "open");
	await expect(hint).toContainText("Step 2 of 4");
	const card = page.locator('[data-active="true"] a.primary');
	const href = await card.getAttribute("href");
	await card.click();
	await expect(page.locator(".volume-text")).toBeVisible();
	await page.clock.fastForward(10000);
	await expect(hint).toContainText("Step 3 of 4");
	await page.keyboard.press("ArrowRight");
	await expect(hint).toContainText("Step 4 of 4");
	await page.getByRole("button", { name: "Back to feed to bookmark" }).click();
	await expect(card).toHaveAttribute("href", href!);
	await expect(hint).toHaveAttribute("data-hint", "save");
	await expect(hint).toContainText("Step 4 of 4");
	await page.getByRole("button", { name: "Save idea" }).click();
	await expect(hint).toHaveCount(0);
});
test.describe("direction practice", () => {
	test.use({ hasTouch: true });
	test("gestures take the reader from Discover into a book", async ({
		page,
	}) => {
		await page.goto("/discover");
		await page.getByRole("button", { name: "Show me around" }).click();
		const hint = page.locator(".walkthrough");
		await expect(hint).toHaveAttribute("data-hint", "browse");
		const { width, height } = page.viewportSize()!;
		const client = await page.context().newCDPSession(page);
		async function swipe(dx: number, dy: number) {
			const x = width / 2 + 60,
				y = height * (dx ? 0.3 : 0.7);
			await client.send("Input.dispatchTouchEvent", {
				type: "touchStart",
				touchPoints: [{ x, y }],
			});
			for (let i = 1; i <= 8; i++) {
				await client.send("Input.dispatchTouchEvent", {
					type: "touchMove",
					touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }],
				});
			}
			await client.send("Input.dispatchTouchEvent", {
				type: "touchEnd",
				touchPoints: [],
			});
		}
		if (width < 600) await swipe(0, -height * 0.6);
		else {
			await page.mouse.move(width / 2, height / 2);
			await page.mouse.wheel(0, 700);
		}
		await expect(hint).toHaveAttribute("data-hint", "open");
		await swipe(-150, 0);
		await expect(hint).toHaveAttribute("data-hint", "turn");
		const paged =
			(await page.locator(".volume-text").getAttribute("data-mode")) === "page";
		await swipe(paged ? -150 : 0, paged ? 0 : -180);
		await expect
			.poll(() =>
				page.evaluate(() => localStorage.getItem("riffle:walkthrough:v1")),
			)
			.toContain("turn");
	});
	test("phone tips describe swipes for the selected reading mode", async ({
		page,
	}) => {
		test.skip(page.viewportSize()!.width > 600, "Phone gestures");
		for (const mode of ["scroll", "page"]) {
			await page.goto(book);
			await page.evaluate(
				({ key, prefs }) =>
					localStorage.setItem(key, JSON.stringify({ prefs, saved: [] })),
				{ key: styleKey(false), prefs: { ...defaults(false), mode } },
			);
			await page.goto(book + "?preview=reader");
			await expect(page.locator(".volume-text")).toHaveAttribute(
				"data-mode",
				mode,
			);
			await expect(page.locator(".reader-tour")).toContainText(
				mode === "page" ? "Swipe left or tap right" : "Swipe up to read on",
			);
		}
	});
	test("both sides turn the real page without leaving the first tip", async ({
		page,
	}) => {
		await page.goto(book + "?preview=reader");
		const tour = page.locator(".reader-tour");
		await expect(tour).toBeVisible();
		await page.evaluate(() => document.fonts.ready);
		const { width, height } = page.viewportSize()!;
		const text = page.locator(".volume-text");
		const at = () => text.evaluate((el) => el.scrollLeft + el.scrollTop);
		const initial = await at();
		const tap = (x: number) =>
			width < 600
				? page.touchscreen.tap(x, height * 0.42)
				: page.mouse.click(x, height * 0.42);
		await tap(width - 10);
		await expect.poll(at).toBeGreaterThan(initial + 100);
		await expect(tour).toBeVisible();
		await tap(10);
		await expect.poll(at).toBeLessThan(initial + 2);
		await expect(tour).toBeVisible();
		await tap(width / 2);
		await expect(tour).toHaveCount(0);
		await expect(page.locator(".volume")).toHaveAttribute("data-quiet", "true");
	});
});
test("preview guides the reader without moving the book", async ({ page }) => {
	await page.goto(book + "?preview=reader");
	const tour = page.locator(".reader-tour");
	await expect(tour).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	const text = page.locator(".volume-text");
	const box = await text.boundingBox();
	for (const title of [
		"Turn the page",
		"Find a chapter",
		"Make it yours",
		...(page.viewportSize()!.width < 600 ? [] : ["Choose a language"]),
		"Keep a passage",
		"Listen along",
		"Meet Pico",
	]) {
		await expect(tour.locator("strong")).toHaveText(title);
		if (title === "Make it yours" && page.viewportSize()!.width < 600)
			await expect(tour).toContainText("Read and listen in");
		await expect(page.locator(".tour-focus")).toBeVisible();
		await expect(tour).toBeInViewport({ ratio: 0.99 });
		await expect(page.locator(".pico-invite")).toHaveCount(0);
		expect(await text.boundingBox()).toEqual(box);
		await tour.locator("button").last().click();
	}
	await expect(tour).toHaveCount(0);
	await page.reload();
	await expect(tour).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(tour).toHaveCount(0);
	await expect(text).toBeVisible();
});
