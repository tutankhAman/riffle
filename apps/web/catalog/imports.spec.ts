import { test, expect } from "@playwright/test";
test.skip(
	process.env.RIFFLE_TEST_IMPORTS !== "true",
	"Use the isolated rehearsal stack.",
);
test("import private books, review scans, recover and delete", async ({
	page,
	baseURL,
}, info) => {
	const password = crypto.randomUUID();
	const email = crypto.randomUUID() + "@example.com";
	await page.goto("/");
	if (info.project.name === "phone")
		await page.getByRole("button", { name: "Open sidebar" }).click();
	await page.getByRole("link", { name: "Add your own book" }).click();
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
		const file = page.getByLabel("Choose a book");
		const add = async (name: string) => {
			if (name === "bad.pdf")
				await file.setInputFiles({
					name,
					mimeType: "application/pdf",
					buffer: Buffer.from("corrupt"),
				});
			else await file.setInputFiles("catalog/examples/" + name);
			await page.getByRole("checkbox").check();
			await button("Import book").click();
		};
		async function remove() {
			await button("Delete").click();
			await button("Confirm deletion").click();
			await expect(
				page.getByText("Your first import will appear here."),
			).toBeVisible();
		}
		await expect(file).toBeVisible();
		await page.screenshot({ path: info.outputPath("private-shelf.png") });
		for (const name of [
			"The Quiet Garden.txt",
			"orchard.epub",
			"digital.pdf",
			"scan.pdf",
		]) {
			await add(name);
			if (name === "scan.pdf") {
				await page.getByText("Review scanned pages", { exact: true }).click();
				await expect(page.getByLabel("Page 1")).toHaveValue(/small bird/);
				await page.getByLabel("Page 1").fill("I checked this page.");
				await page.screenshot({ path: info.outputPath("review.png") });
				await button("Approve reviewed text").click();
				await expect(page.getByText("I checked this page.")).toBeVisible();
			} else {
				await page.getByText("Read book", { exact: true }).click();
				await expect(
					page.getByText("A small bird stopped at the gate."),
				).toBeVisible();
			}
			if (name.endsWith(".txt")) {
				const listen = button(
					info.project.name === "phone"
						? "Start listening"
						: "Listen from here",
				);
				await page.locator("summary").click();
				await expect(listen).toHaveCount(0);
				await page.getByRole("checkbox").check();
				await expect(listen).toBeVisible();
				await page.screenshot({ path: info.outputPath("private-reader.png") });
			}
			await page.goBack();
			if (name.endsWith(".txt")) {
				await add(name);
				await expect(page.getByText(/Already imported/)).toBeVisible();
			}
			await remove();
		}
		await add("bad.pdf");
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
