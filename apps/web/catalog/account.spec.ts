import { expect, type Page, test } from "@playwright/test";

test("prepared reading and preferences sync across devices until account deletion", async ({
	page,
	browser,
	request,
	baseURL,
}) => {
	if (!baseURL) throw Error("The live catalog server is required");
	const email = crypto.randomUUID() + "@example.com";
	const password = crypto.randomUUID();
	let deleted = false;
	let second: Page | undefined;

	async function login(client: Page, create: boolean) {
		await client.goto("/profile");
		await client.getByRole("link", { name: "Log in or sign up" }).click();
		await client.getByLabel("Email").waitFor();
		if (create)
			await client
				.getByRole("button", { name: "Sign up", exact: true })
				.click();
		if (create) {
			await client.getByLabel("Name", { exact: true }).fill("Mira Patel");
			await client
				.getByLabel("Confirm password", { exact: true })
				.fill(password);
		}
		await client.getByLabel("Email").fill(email);
		await client.getByLabel("Password", { exact: true }).fill(password);
		await client.locator('button[type="submit"]').click();
		if (!create) {
			await expect(client).toHaveURL(/\/discover/);
			await client.locator(".login-loader").waitFor({ state: "detached" });
			await client.goto("/profile");
		}
		if (create)
			await client.getByRole("button", { name: "Skip", exact: true }).click();
		await expect(client.getByText("Synced", { exact: true })).toBeVisible();
	}

	try {
		await login(page, true);
		// Use a fixed short passage so the real dwell and sync fit the test timeout.
		await page.goto("/discover/pride-and-prejudice-v1-1");
		const active = page.locator('[data-active="true"]');
		const read = active.locator('[href^="/read/"]');
		await expect(read).toBeVisible();
		const idea = (await read.getAttribute("href"))!.slice("/read/".length);
		await expect
			.poll(
				async () => {
					const response = await page.request.get("/v1/me/library");
					expect(response.ok()).toBe(true);
					const { data } = await response.json();
					const preview = Object.values<{
						previews?: Record<string, number>;
						seen: string[];
					}>(data.history).find((book) => book.previews?.[idea]);
					return preview?.seen;
				},
				{ timeout: 20000 },
			)
			.toEqual([]);
		await active.getByRole("button", { name: "Save idea" }).click();
		await active.getByRole("button", { name: "Like idea" }).click();
		await active.getByRole("button", { name: "Card settings" }).click();
		await active.getByLabel("Card language").click();
		await active
			.getByLabel("Choose language")
			.getByRole("button", { name: "हिन्दी" })
			.click();
		await page.keyboard.press("Escape");
		await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
		await read.click();
		const paragraph = page.locator('[data-volume="0"]');
		await expect(paragraph).toContainText(
			"It is a truth universally acknowledged",
		);
		await expect(paragraph).toBeInViewport({ ratio: 0.55 });
		// Keep the passage focused until a real exposure reaches the server.
		await expect
			.poll(
				async () => {
					const response = await page.request.get("/v1/me/library");
					expect(response.ok()).toBe(true);
					const { data } = await response.json();
					return Object.values<{ finished: Record<string, number> }>(
						data.history,
					).some((book) => book.finished[idea]);
				},
				{ timeout: 25000 },
			)
			.toBe(true);
		await page.goto("/volume/" + idea + "/35");
		await expect(page.locator('[data-volume="35"]')).toBeVisible();
		await expect
			.poll(
				async () => {
					const { data } = await (
						await page.request.get("/v1/me/library")
					).json();
					return Object.values<{ volume?: { position: number } }>(
						data.history,
					).some((entry) => (entry.volume?.position ?? 0) >= 35);
				},
				{ timeout: 12000 },
			)
			.toBe(true);
		await page.goto("/preferences");
		await page.getByRole("button", { name: "Large text", exact: true }).click();
		// Preferences is already the profile page. Keep it mounted while the save completes.
		await page.getByRole("button", { name: "Manage account" }).click();
		await expect(page.getByText("Synced", { exact: true })).toBeVisible();

		second = await browser.newPage({
			baseURL,
			viewport:
				page.viewportSize()?.width === 390
					? { width: 1440, height: 900 }
					: { width: 390, height: 844 },
		});
		await login(second, false);
		const stats = second.locator(".stats");
		await expect(stats.getByText("Started").locator("strong")).toHaveText("1");
		await expect(stats.getByText("Saved ideas").locator("strong")).toHaveText(
			"1",
		);
		await second.goto("/stats");
		await expect(second.locator(".dna progress")).toHaveAttribute(
			"value",
			"100",
		);
		const offsetMinutes = await second.evaluate(() =>
			new Date().getTimezoneOffset(),
		);
		const profile = await (
			await second.request.get("/v1/me/profile", { params: { offsetMinutes } })
		).json();
		expect(profile.ms).toBeGreaterThan(0);
		expect(profile.saved).toBe(1);
		expect(profile.dna).toEqual([
			{ name: await second.locator(".dna span").innerText(), percent: 100 },
		]);
		const { data } = await (await second.request.get("/v1/me/library")).json();
		expect(data.saved).toEqual([idea]);
		await expect(
			second.getByRole("link", { name: /Resume reading/ }).first(),
		).toHaveAttribute(
			"href",
			new RegExp(
				`^/volume/pride-and-prejudice-v1-\\d+/${data.history["pride-and-prejudice"].volume.position}\\?resume$`,
			),
		);
		expect(data.ideaLikes).toEqual([idea]);
		await second.goto("/preferences");
		await expect(second.getByLabel("Discover language")).toHaveValue("hi");
		await expect(
			second.getByRole("button", { name: "Large text", exact: true }),
		).toHaveAttribute("aria-pressed", "true");

		await page.getByText("Delete account", { exact: true }).click();
		await page.getByLabel("Password", { exact: true }).fill(password);
		await page.getByText("Permanently delete account").click();
		await expect(
			page.getByRole("heading", { name: "Guest reader" }),
		).toBeVisible();
		for (const client of [page, second])
			expect((await client.request.get("/v1/me/library")).status()).toBe(401);
		deleted = true;
	} finally {
		await second?.close();
		if (!deleted) {
			const headers = { origin: new URL(baseURL).origin };
			const session = await request.post("/api/auth/sign-in/email", {
				headers,
				data: { email, password },
			});
			if (session.ok())
				await expect(
					await request.post("/api/auth/delete-user", {
						headers,
						data: { password },
					}),
				).toBeOK();
		}
	}
});
