import { test, expect } from "@playwright/test";
test.skip(
	process.env.RIFFLE_TEST_IMPORTS !== "true",
	"Use the isolated rehearsal stack.",
);
test("import private books, read scans, recover and delete", async ({
	page,
	baseURL,
}, info) => {
	test.setTimeout(110000);
	const password = crypto.randomUUID();
	const email = crypto.randomUUID() + "@example.com";
	await page.goto("/imports");
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	await page.getByRole("link", { name: "Log in or sign up" }).click();
	await button("Sign up").click();
	await page.getByLabel("Name", { exact: true }).fill("Mira Patel");
	await page.getByLabel("Confirm password", { exact: true }).fill(password);
	await page.getByLabel("Email").fill(email);
	await page.getByLabel("Password", { exact: true }).fill(password);
	await button("Create account").click();
	try {
		await page.getByRole("button", { name: "Skip", exact: true }).click();
		await expect(
			page.getByRole("heading", { name: /get you started/ }),
		).toBeHidden();
		await page.goto("/imports");
		const file = page.getByLabel("Choose a book");
		const add = async (name: string) => {
			if (name === "bad.pdf")
				await file.setInputFiles({
					name,
					mimeType: "application/pdf",
					buffer: Buffer.from("corrupt"),
				});
			else await file.setInputFiles("catalog/examples/" + name);
			await button("Just read").click();
		};
		async function remove() {
			const manage = page.getByRole("button", { name: /Manage books/ });
			if (await manage.isVisible()) await manage.click();
			await button("Delete").click();
			await button("Confirm deletion").click();
			await expect(
				page.getByText("Only you can see your books and cards."),
			).toBeVisible();
		}
		await expect(file).toBeVisible();
		await page.screenshot({
			animations: "disabled",
			path: info.outputPath("private-shelf.png"),
		});
		for (const name of [
			"The Quiet Garden.txt",
			"orchard.epub",
			"digital.pdf",
			"scan.pdf",
		]) {
			await add(name);
			await expect(page).toHaveURL(/\/library\//);
			await page.locator(".desk-read").click({ timeout: 30000 });
			await expect(page.locator(".volume-text")).toContainText(/small bird/i);
			if (name.endsWith(".txt")) {
				await page.locator(".private-audio summary").click();
				await expect(
					page.getByLabel(/Listen from here|Start listening/),
				).toHaveCount(0);
				await page
					.locator(".private-audio input[type=checkbox]")
					.first()
					.check();
				await expect(
					page
						.getByRole("button", { name: /Listen from here|Start listening/ })
						.first(),
				).toBeVisible();
			}
			await page.goto("/library");
			await expect(page.locator(".volumes button")).toHaveCount(1);
			await expect(page.locator(".cover-grid button")).toHaveCount(1);
			await page.screenshot({
				path: info.outputPath("shelf-" + name + ".png"),
			});
			await page.goto("/imports");
			await page.getByRole("button", { name: /Manage books/ }).waitFor();
			if (name.endsWith(".txt")) {
				await add(name);
				await expect(page.getByText(/already in your library/)).toBeVisible();
			}
			await remove();
		}
		await add("bad.pdf");
		await page.getByRole("link", { name: "Retry import" }).click();
		await button("Retry import").click();
		await expect(button("Retry import")).toBeVisible();
		await remove();
	} finally {
		const result = await page.request.post("/api/auth/delete-user", {
			headers: { origin: new URL(baseURL!).origin },
			data: { password },
		});
		expect(result.ok()).toBe(true);
	}
});

test("import pane keeps navigation usable", async ({ page }, info) => {
	await page.goto("/imports");
	const pane = page.locator(".import-flow");
	await expect(pane).toBeVisible();
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	if (info.project.name === "desktop") {
		const width = await pane.evaluate((node) => node.clientWidth);
		await button("Collapse sidebar").click();
		await expect
			.poll(() => pane.evaluate((node) => node.clientWidth))
			.toBeGreaterThan(width);
		await button("Expand sidebar").click();
	}
	await page
		.locator(info.project.name === "desktop" ? ".sidebar" : ".mobile-pill")
		.getByRole("link", { name: "Library", exact: true })
		.click();
	await expect(page).toHaveURL(/\/library$/);
});
