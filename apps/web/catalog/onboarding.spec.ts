import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

test("signup opens setup, saves the reader’s choices and manages one private photo", async ({
	page,
	baseURL,
}) => {
	const reduced = page.viewportSize()!.width < 700;
	await page.emulateMedia({
		reducedMotion: reduced ? "reduce" : "no-preference",
	});
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const password = crypto.randomUUID();
	await page.goto("/login");
	await button("Sign up").click();
	for (const [label, value] of Object.entries({
		Name: "Mira Patel",
		Email: crypto.randomUUID() + "@example.com",
		Password: password,
		"Confirm password": password,
	}))
		await page.getByLabel(label, { exact: true }).fill(value);
	await button("Create account").click();
	try {
		const expansion = page.locator(".login-expansion");
		if (!reduced) await expect(expansion).toBeAttached();
		const title = page.getByRole("heading", { name: "Let’s get you started" });
		await expect(title).toBeFocused();
		await expect(expansion).toHaveCount(0);
		if (reduced)
			expect(
				await title.evaluate((el) => el.parentElement!.getAnimations().length),
			).toBe(0);
		await expect(page.locator(".genre-choice")).toHaveCount(8);
		await expect(page.locator(".genre-book img")).toHaveCount(24);
		await button("Show titles").click();
		await expect(
			page
				.locator(".genre-titles")
				.getByText("Pride and Prejudice", { exact: true }),
		).toBeVisible();
		await button("Hide titles").click();
		await button("Romance").click();
		await button("Fiction").click();
		await expect(button("Romance")).toHaveAttribute("aria-pressed", "true");
		await page
			.getByRole("group", { name: "Narration language" })
			.getByRole("button", { name: "Bengali narration" })
			.click();
		await button("Large").click();
		await button("Mist").click();
		const file = page.getByLabel("Profile photo", { exact: true });
		await file.setInputFiles({
			name: "too-big.jpg",
			mimeType: "image/jpeg",
			buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
		});
		await expect(page.getByRole("alert")).toContainText("5 MB");
		await file.setInputFiles(
			fileURLToPath(
				new URL("../src/account/sleeping-tabby.webp", import.meta.url),
			),
		);
		const photo = page.locator(
			".photo-frame img, .profile-dialog img.journal-photo",
		);
		await expect
			.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
			.toBe(384);
		await button("Continue").click();
		const quote = page.locator(".welcome-quote");
		if (!reduced) {
			await expect(quote).toContainText("There is no Frigate like a Book");
			await expect(quote.getByRole("link")).toHaveText("— Emily Dickinson");
		}
		await expect(page).toHaveURL(/\/discover/);
		await expect(page.locator('[data-page="discover"] main')).toBeVisible();
		await expect(quote).toHaveCount(0, { timeout: 7000 });
		await page.goto("/profile");
		await expect(page.getByText("Synced", { exact: true })).toBeVisible();
		await page.reload();
		await button("Edit profile").click();
		await expect(button("Change photo")).toBeVisible();
		await expect
			.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
			.toBe(384);
		const library = await (await page.request.get("/v1/me/library")).json();
		expect(library.data.taste).toMatchObject({
			genres: ["Romance", "Fiction"],
			narrationLocale: "bn",
			large: true,
			introduced: true,
		});
		await button("Remove").click();
		await expect(button("Upload photo")).toBeVisible();
		await button("Save changes").click();
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await page.goto("/volume/pride-and-prejudice-v1-1/0");
		await expect(page.locator(".volume")).toHaveCSS(
			"background-color",
			"rgb(228, 235, 233)",
		);
	} finally {
		const response = await page.request.post("/api/auth/delete-user", {
			headers: { origin: new URL(baseURL!).origin },
			data: { password },
		});
		expect(response.ok()).toBe(true);
	}
});

test("returning readers see the Riffle loader until Discover is ready", async ({
	page,
	request,
	baseURL,
}) => {
	const origin = new URL(baseURL!).origin;
	const email = crypto.randomUUID() + "@example.com",
		password = crypto.randomUUID();
	const created = await request.post("/api/auth/sign-up/email", {
		headers: { origin },
		data: { name: "Mira Patel", email, password, confirmPassword: password },
	});
	expect(created.ok()).toBe(true);
	try {
		await page.emulateMedia({
			reducedMotion:
				page.viewportSize()!.width < 700 ? "reduce" : "no-preference",
		});
		// Keep the library refresh pending while checking the loading screen.
		let release!: () => void;
		const ready = new Promise<void>((resolve) => {
			release = resolve;
		});
		let reads = 0;
		await page.route("**/v1/me/library", async (route) => {
			if (++reads === 2) await ready;
			await route.continue();
		});
		await page.goto("/profile");
		await page.getByRole("link", { name: "Log in or sign up" }).click();
		await page.getByLabel("Email").fill(email);
		await page.getByLabel("Password", { exact: true }).fill(password);
		await page.locator('button[type="submit"]').click();
		const loader = page.locator(".login-loader");
		try {
			await expect(
				loader.getByRole("status", { name: "Opening Riffle" }),
			).toBeVisible();
			await expect(loader.locator(".opening-line p")).not.toBeEmpty();
		} finally {
			release();
		}
		await expect(page).toHaveURL(/\/discover/);
		await expect(loader).toHaveCount(0);
		await expect(page.locator('[data-page="discover"] main')).toBeVisible();
		await expect(page.locator(".reader-setup,.welcome-quote")).toHaveCount(0);
	} finally {
		const response = await request.post("/api/auth/delete-user", {
			headers: { origin },
			data: { password },
		});
		expect(response.ok()).toBe(true);
	}
});
