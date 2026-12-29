import { expect, test } from "@playwright/test";
import { withReader } from "./reader-session";

test("private upload explains storage, survives a failed chunk and cancels before submission", async ({
	page,
	baseURL,
}, info) => {
	await withReader(page, baseURL, async () => {
		let chunks = 0,
			submitted = 0;
		await page.route("**/v1/me/imports/shelf", (r) => {
			if (r.request().method() === "POST") {
				submitted++;
				return r.abort();
			}
			return r.fulfill({
				json: { enabled: true, cloud: true, canAnalyze: true, items: [] },
			});
		});
		await page.route("**/v1/me/imports/chunk?*", async (r) => {
			chunks++;
			if (chunks === 2) return r.abort();
			if (chunks === 4)
				await new Promise((resolve) => setTimeout(resolve, 2500));
			return r.fulfill({ status: 204 }).catch(() => {});
		});
		await page.goto("/imports");
		await page.getByLabel("Choose a book").setInputFiles({
			name: "A long title for my private copy of Pride and Prejudice.txt",
			mimeType: "text/plain",
			buffer: Buffer.alloc(4 * 1024 * 1024),
		});
		await expect(page.getByText(/stores the original/)).toBeVisible({
			timeout: 3000,
		});

		const add = page.getByRole("button", { name: "Just read" });
		if (info.project.name === "phone") {
			const navigation = await page.locator(".mobile-pill").boundingBox();
			const button = await add.boundingBox();
			expect(button!.y + button!.height).toBeLessThan(navigation!.y);
		}
		await page.screenshot({
			path: info.outputPath("consent.png"),
			fullPage: true,
		});
		await add.click();
		await expect(page.getByRole("alert")).toContainText("Upload interrupted");
		await add.click();
		await expect(page.getByRole("status")).toContainText("2 of 2");
		const cancel = page.getByRole("button", { name: "Cancel upload" });
		await expect(cancel).toBeInViewport({ ratio: 1 });
		await cancel.click();
		await expect(add).toBeEnabled();
		await expect(page.getByRole("status")).toHaveText("Upload cancelled.");
		expect(submitted).toBe(0);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);
	});
});
