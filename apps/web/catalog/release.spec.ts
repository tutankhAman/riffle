import { test, expect } from "@playwright/test";

test("integrated build serves only prepared content with same-origin authentication", async ({
	page,
	request,
	baseURL,
}) => {
	test.skip(
		baseURL !== "http://127.0.0.1:" + (process.env.RIFFLE_LOCAL_PORT ?? "4176"),
	);
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	page.on("response", (r) => {
		if (r.status() >= 400 && !r.url().includes("/v1/audio/"))
			errors.push(new URL(r.url()).pathname);
	});
	await page.goto("/");
	const active = page.locator('[data-active="true"]');
	await expect(active.locator("h1")).toBeVisible();
	await expect
		.poll(() =>
			active
				.locator(".book img")
				.evaluate((image: HTMLImageElement) => image.naturalWidth),
		)
		.toBeGreaterThan(0);
	await active.getByRole("button", { name: "Card settings" }).click();
	await active.getByLabel("Card language").click();
	await active
		.getByLabel("Choose language")
		.getByRole("button", { name: "हिन्दी" })
		.click();
	await page.keyboard.press("Escape");
	await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
	await active.locator('[href^="/read/"]').click();
	await expect(page.locator(".volume-text")).toBeVisible();
	await page.locator(".volume-name").click();
	await page.getByRole("link", { name: "Explore this idea" }).click();
	await expect(page.locator(".prepared-answer")).toBeVisible();
	await page.getByRole("link", { name: "Read the passage" }).click();
	await page.reload();
	await expect(page.getByText("Options", { exact: true })).toBeVisible();
	await page.goto("/profile");
	await page.getByRole("link", { name: "Log in or sign up" }).click();
	await expect(page.getByLabel("Email")).toBeVisible();
	await expect(page.getByText(/test account/i)).toHaveCount(0);
	expect(errors).toEqual([]);
	for (const path of [
		"/fixtures/next.json",
		"/crow.wav",
		"/.env",
		"/v1/books/ledger",
		"/.riffle/private",
		"/catalog-build",
	])
		expect((await request.get(path)).status()).toBe(404);
});
