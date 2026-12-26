import { test, expect } from "@playwright/test";

test("login keeps the form steady and respects motion preferences", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/#/profile");
	await page.getByRole("link", { name: "Log in or sign up" }).click();
	await expect(page).toHaveURL(/#\/login$/);
	const covers = page.locator(".book-sea img");
	await expect(covers).toHaveCount(18);
	const moving = () =>
		page
			.locator(".book-sea")
			.evaluate((sea) =>
				sea
					.getAnimations({ subtree: true })
					.some((animation) => animation.playState === "running"),
			);
	await expect.poll(moving).toBe(false);
	await page.getByRole("button", { name: "Resume motion" }).click();
	await expect.poll(moving).toBe(true);
	const card = page.locator(".login-card");
	const rect = await card.boundingBox();
	// Playwright's hover waits for a stationary bounding box.
	const book = covers.nth(10);
	const bounds = await book.boundingBox();
	if (!bounds) throw new Error("Missing book");
	const x = bounds.x + bounds.width / 2,
		y = bounds.y + bounds.height / 2;
	// Measure relative to the drifting parent so idle motion can't pass
	// the interaction test on its own.
	const displacement = () =>
		book.evaluate((img) => {
			const rect = img.getBoundingClientRect(),
				base = img.parentElement!.getBoundingClientRect();
			return rect.x + rect.width / 2 - base.x - base.width / 2;
		});
	await page.mouse.move(x + 24, y);
	await expect.poll(displacement).toBeLessThan(-30);
	await page.mouse.move(x - 105, y, { steps: 8 });
	await expect.poll(displacement).toBeGreaterThan(15);
	await page.mouse.move(640, 360);
	await expect.poll(displacement).toBeCloseTo(0, 0);
	await page.getByRole("button", { name: "Pause motion" }).click();
	await expect.poll(moving).toBe(false);
	await page.getByRole("button", { name: "Sign up" }).click();
	const password = page.getByLabel("Password", { exact: true });
	await page.keyboard.press("Tab");
	await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(page.getByLabel("Email")).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(password).toBeFocused();
	const tabby = card.locator(".login-tabby");
	await expect
		.poll(() => tabby.evaluate((img: HTMLImageElement) => img.naturalWidth))
		.toBeGreaterThan(0);
	await expect(tabby).toBeVisible();
	await expect(password).toHaveAttribute("autocomplete", "new-password");
	await page
		.getByRole("button", { name: "Show password", exact: true })
		.click();
	await expect(password).toHaveAttribute("type", "text");
	await page.locator(".login-tabs").getByText("Log in").click();
	await expect(password).toHaveAttribute("type", "password");
	await expect(page.getByLabel("Name", { exact: true })).toHaveCount(0);
	await expect(
		page.getByLabel("Confirm password", { exact: true }),
	).toHaveCount(0);
	expect(await card.boundingBox()).toEqual(rect);
	await page.getByText("Continue as guest").click();
	await expect(page).toHaveURL(/#\/profile$/);
});

test("sign-up catches invalid fields before sending credentials", async ({
	page,
}) => {
	let submitted = false;
	await page.route("**/api/auth/sign-up/email", (route) => {
		submitted = true;
		return route.abort();
	});
	await page.goto("/#/login");
	await page.getByRole("button", { name: "Sign up" }).click();
	const name = page.getByLabel("Name", { exact: true });
	const confirm = page.getByLabel("Confirm password", { exact: true });
	const submit = page.getByRole("button", { name: "Create account" });
	await name.fill("   ");
	await page.getByLabel("Email").fill("reader@example.com");
	await page.getByLabel("Password", { exact: true }).fill(crypto.randomUUID());
	await confirm.fill(crypto.randomUUID());
	await submit.click();
	await expect(name).toBeFocused();
	await expect(page.getByRole("alert")).toHaveText("Enter your name.");
	await name.fill("Mira");
	await submit.click();
	await expect(confirm).toBeFocused();
	await expect(page.getByRole("alert")).toContainText("don’t match");
	await page
		.getByRole("button", { name: "Show password confirmation" })
		.click();
	await expect(confirm).toHaveAttribute("type", "text");
	await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
		"type",
		"password",
	);
	await confirm.fill("correcting");
	await expect(page.getByRole("alert")).toHaveCount(0);
	expect(submitted).toBe(false);
});
