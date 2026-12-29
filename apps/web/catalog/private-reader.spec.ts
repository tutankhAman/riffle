import { pickLanguage } from "./pick-language";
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
	await page.goto("/imports");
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
		await expect(page).toHaveURL(/\/discover/);
		await page.locator(".welcome-quote").waitFor({ state: "detached" });
		await page.goto("/imports/" + id);
		const permission = page.getByRole("dialog", {
			name: "Translate private book",
		});
		await expect(permission).toContainText("Tamil");
		await permission.getByRole("button", { name: "Cancel" }).click();
		// Public samples never require consent to send a private book.
		const bookAudio: string[] = [];
		page.on("request", (request) => {
			if (request.url().includes(id + "/audio?part=book"))
				bookAudio.push(request.url());
		});
		await page.locator(".aa-trigger").click();
		await page.locator(".voice-trigger").click();
		const demo = page.waitForResponse("**/v1/voice-demos/en/shubh");
		await page.getByRole("button", { name: "Preview Shubh" }).click();
		expect((await demo).status()).toBe(200);
		await page.getByRole("radio", { name: /Shubh/ }).check();
		await page.getByRole("button", { name: "Use Shubh" }).click();
		await expect(
			page.getByRole("button", { name: "Narrator, Shubh" }),
		).toBeVisible();
		await page.getByRole("button", { name: "Close preferences" }).click();
		expect(bookAudio).toEqual([]);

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
		const language = page.locator(".volume-bar > .language-trigger");
		if (page.viewportSize()!.width > 600)
			await expect(language).toHaveText("English");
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
		await pickLanguage(page, "od");
		await expect(
			page.getByRole("dialog", { name: "Translate private book" }),
		).toBeVisible();
		expect(requests).toBe(0);
		await page.getByRole("button", { name: "Agree and translate" }).click();
		const paragraph = page.locator('[data-volume="30"]');
		await expect(paragraph).toHaveAttribute("lang", "or");
		await expect(page.locator(".volume-text h2").first()).toHaveAttribute(
			"lang",
			"or",
		);
		await expect(paragraph).toContainText("ଓଡ଼ିଆ");
		if (page.viewportSize()!.width > 600)
			await expect(language).toHaveText("Odia");
		await pickLanguage(page, "en");
		await expect(paragraph).toContainText("Entry 30");
		await pickLanguage(page, "od");
		await expect(paragraph).toContainText("ଓଡ଼ିଆ");
		await page.locator(".private-audio summary").click();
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
