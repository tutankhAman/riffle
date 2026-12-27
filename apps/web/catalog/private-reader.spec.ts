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
	await page.getByRole("link", { name: "Log in or sign up" }).click();
	await page.getByRole("button", { name: "Sign up" }).click();
	await page.getByLabel("Name", { exact: true }).fill("Mira Patel");
	await page.getByLabel("Confirm password", { exact: true }).fill(password);
	await page.getByLabel("Email").fill(crypto.randomUUID() + "@example.com");
	await page.getByLabel("Password", { exact: true }).fill(password);
	await create.click();
	try {
		await page.getByRole("button", { name: "Tamil narration" }).click();
		await page.getByRole("button", { name: "Continue", exact: true }).click();
		await expect(page).toHaveURL(/#\/discover/);
		await page.locator(".welcome-quote").waitFor({ state: "detached" });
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
		const language = page.getByRole("combobox", { name: "Listen in" });
		await expect(language.locator("option")).toHaveCount(11);
		await expect(language).toHaveValue("ta");
		await expect(page.locator(".volume-text")).not.toHaveAttribute(
			"lang",
			"ta",
		);
		let requests = 0;
		await page.route(endpoint + "/audio?part=translation**", (route) => {
			requests++;
			expect(route.request().headers()["x-translation-consent"]).toBe("sarvam");
			return route.fulfill({ json: { text: "ଓଡ଼ିଆ ".repeat(40) } });
		});
		await page.locator(".private-audio summary").click();
		await page.locator(".aa-trigger").click();
		const read = page.getByRole("combobox", { name: "Read in" });
		await read.selectOption("od");
		await page.waitForTimeout(400);
		expect(requests).toBe(0);
		await page.getByLabel(/translation rights/).check();
		const paragraph = page.locator('[data-volume="30"]');
		await expect(paragraph).toHaveAttribute("lang", "or");
		await expect(page.locator(".volume-text h2").first()).toHaveAttribute(
			"lang",
			"or",
		);
		await expect(paragraph).toContainText("ଓଡ଼ିଆ");
		await expect(page.locator(".private-audio select")).toHaveValue("ta");
		await read.selectOption("");
		await expect(paragraph).toContainText("Entry 30");
		await page.getByLabel("Close preferences").click();
		await page.locator(".private-audio summary").click();
		await language.selectOption("od");
		await expect(page.locator(".volume-text")).not.toHaveAttribute(
			"lang",
			"or",
		);
		await page.locator(".private-audio input").check();
		await expect(
			page
				.getByRole("group", { name: "AI audiobook in Odia" })
				.getByRole("button", { name: /Listen from here|Start listening/ }),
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
