import { expect, test } from "@playwright/test";
test("Profile switches between the guest mascot, reader avatar and saved photo", async ({
	page,
}, info) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/profile");
	const mascot = page.locator("main .journal-mascot");
	const photo = page.locator("main img.journal-photo");
	await expect(mascot).toBeVisible();
	await expect(page.locator(".journal-week li")).toHaveCount(7);
	await expect(page.locator(".journal-week [aria-current=date]")).toHaveCount(
		1,
	);
	await page
		.getByRole("button", { name: "Reading preferences", exact: true })
		.waitFor();
	await expect(page.locator(".journal-identity h2")).toHaveCSS(
		"font-family",
		/Newsreader/,
	);
	for (const selector of [
		".reader-journal h1",
		".journal-week h2",
		".stats strong",
		".journal-section",
		".reader-journal .setting",
		".circle-main strong",
	])
		await expect(page.locator(selector).first()).toHaveCSS(
			"font-family",
			/DM Sans/,
		);
	await page.screenshot({ path: info.outputPath("guest.png") });
	await page.goto("/friends");
	await page.getByRole("button", { name: "Sign up", exact: true }).click();
	const password = crypto.randomUUID();
	await page.getByLabel("Name", { exact: true }).fill("Mira Kapoor");
	await page.getByLabel("Email").fill(crypto.randomUUID() + "@example.com");
	await page.getByLabel("Password", { exact: true }).fill(password);
	await page.getByLabel("Confirm password", { exact: true }).fill(password);
	await page.locator('button[type="submit"]').click();
	await page.getByRole("button", { name: "Continue", exact: true }).click();
	await page.getByRole("heading", { name: "Friends", exact: true }).waitFor();
	await page.goto("/profile");
	await expect(
		page.getByRole("heading", { name: "Mira Kapoor" }),
	).toBeVisible();
	await expect(mascot).toHaveCount(0);
	await expect(page.locator(".journal-meta")).toContainText("@");
	await expect(page.getByRole("heading", { name: "Mira Kapoor" })).toHaveCSS(
		"font-family",
		/Newsreader/,
	);
	await page
		.getByRole("button", { name: "Reading preferences", exact: true })
		.waitFor();
	await page.screenshot({ path: info.outputPath("reader.png") });
	const edit = page.getByRole("button", { name: "Edit profile" });
	const dialog = page.getByRole("dialog", { name: "Edit profile" });
	await edit.click();
	await expect(dialog).toBeVisible();
	await page.screenshot({ path: info.outputPath("editor.png") });
	const username = dialog.getByLabel("Username", { exact: true });
	const save = dialog.getByText("Save changes");
	const custom = "mira." + crypto.randomUUID().slice(0, 8);
	await username.fill("a b");
	await expect(save).toBeDisabled();
	await username.fill("@" + custom.toUpperCase());
	await expect(username).toHaveValue(custom);
	await dialog.getByLabel("Profile photo").setInputFiles({
		name: "bad.jpg",
		mimeType: "image/jpeg",
		buffer: Buffer.from("invalid image"),
	});
	await expect(dialog.getByText(/couldn’t be opened/)).toBeVisible();
	await page.getByLabel("Display name").fill("  ");
	await expect(dialog.getByText("Save changes")).toBeDisabled();
	await page.getByLabel("Display name").fill("Mira Rao");
	await dialog.getByText("Cancel").click();
	await expect(
		page.getByRole("heading", { name: "Mira Kapoor" }),
	).toBeVisible();
	await edit.click();
	await expect(username).not.toHaveValue(custom);
	await username.fill(custom);
	await dialog.getByRole("switch").check();
	await page.getByLabel("Display name").fill("Mira Rao");
	await page
		.getByLabel("Profile photo", { exact: true })
		.setInputFiles("src/friends/hills.webp");
	await dialog.getByRole("slider").press("ArrowRight");
	await dialog.locator("canvas").press("ArrowLeft");
	await page.screenshot({ path: info.outputPath("crop.png") });
	await page.route("**/v1/me/profile", (r) => r.abort(), { times: 1 });
	await dialog.getByText("Save changes").click();
	await expect(dialog.getByRole("alert")).toBeVisible();
	await dialog.getByText("Save changes").click();
	await expect(dialog).toHaveCount(0);
	await expect(photo).toBeVisible();
	await expect(page.locator(".journal-meta")).toHaveText("@" + custom);
	await page.reload();
	await expect(page.getByRole("heading", { name: "Mira Rao" })).toBeVisible();
	await expect(photo).toBeVisible();
	expect(
		await photo.evaluate((img) => (img as HTMLImageElement).naturalWidth),
	).toBeGreaterThan(0);
	await page.setViewportSize({ width: 1280, height: 850 });
	await edit.click();
	await expect(dialog).toBeVisible();
	await expect(username).toHaveValue(custom);
	await expect(dialog.getByRole("switch")).toBeChecked();
	await page.screenshot({ path: info.outputPath("desktop.png") });
	await page.getByRole("button", { name: "Remove", exact: true }).click();
	await dialog.getByText("Save changes").click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator("main span.journal-photo")).toBeVisible();
	await page.getByRole("link", { name: "View as a friend" }).click();
	await expect(
		page.getByRole("heading", { name: "Your profile" }),
	).toBeVisible();
	await page.goto("/profile");
	await page.getByRole("button", { name: "Sign out", exact: true }).click();
	await expect(mascot).toBeVisible();
	await expect(page.locator(".journal-photo")).toHaveCount(0);
});
