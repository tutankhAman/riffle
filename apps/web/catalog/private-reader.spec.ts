import { expect, test } from "@playwright/test";

test("imported text gets a private bookmark, Aa and explicit narration consent", async ({
	page,
	baseURL,
}) => {
	const id = crypto.randomUUID();
	const password = crypto.randomUUID();
	const endpoint = "**/v1/me/imports/" + id;
	await page.route(endpoint, (route) =>
		route.fulfill({
			json: {
				id,
				title: "Private notebook",
				stage: "ready",
				format: "epub",
				canGenerate: true,
				blocks: Array.from({ length: 60 }, (_, i) => ({
					chapter: i < 30 ? "Morning" : "Evening",
					text:
						"Entry " +
						i +
						". " +
						"The path wound through the woods toward the shore. ".repeat(8),
				})),
			},
		}),
	);
	await page.goto("/#/imports");
	const create = page.getByRole("button", {
		name: "Create account",
		exact: true,
	});
	await create.click();
	await page.getByLabel("Email").fill(crypto.randomUUID() + "@example.com");
	await page.getByLabel("Password").fill(password);
	await create.click();
	try {
		await page.getByText("Keep separate").click();
		await page.getByRole("button", { name: "Skip", exact: true }).click();
		await page.goto("/#/imports/" + id);
		await expect(
			page.getByLabel("Reading preferences", { exact: true }).first(),
		).toBeVisible();
		await page.getByRole("button", { name: "Go to chapter" }).click();
		await page
			.getByRole("dialog", { name: "Contents" })
			.getByRole("button", { name: "Evening", exact: true })
			.click();
		await expect(page.locator('[data-volume="30"]')).toBeInViewport();
		await page.locator(".private-audio summary").click();
		await expect(
			page.getByLabel(/Listen from here|Start listening/),
		).toHaveCount(0);
		await page.locator(".private-audio input").check();
		await expect(
			page.getByLabel(/Listen from here|Start listening/),
		).toBeVisible();
		await page.waitForTimeout(1100);
		await page.reload();
		await expect(page.locator('[data-volume="30"]')).toBeInViewport();
		await expect(
			page.getByLabel(/Listen from here|Start listening/),
		).toHaveCount(0);
	} finally {
		const res = await page.request.post("/api/auth/delete-user", {
			headers: { origin: new URL(baseURL!).origin },
			data: { password },
		});
		expect(res.ok()).toBe(true);
	}
});
