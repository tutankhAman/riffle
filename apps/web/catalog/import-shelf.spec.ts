import { expect, test } from "@playwright/test";
import { withReader } from "./reader-session";

const shelf = "/v1/me/imports/shelf";

test("the private shelf reaches the authenticated API before the site fallback", async ({
	page,
	baseURL,
}) => {
	expect((await page.request.get(shelf)).status()).toBe(401);
	await withReader(page, baseURL, async (owner) => {
		const wrong = await page.request.get(shelf, {
			headers: { "x-reader": "another-reader" },
		});
		expect(wrong.status()).toBe(403);
		const response = await page.request.get(shelf, {
			headers: { "x-reader": owner },
		});
		expect(response.status()).toBe(200);
		expect((await response.json()).items).toEqual([]);
	});
});

test("a failed shelf replaces the loading state and retries without uploading", async ({
	page,
	baseURL,
}) => {
	await withReader(page, baseURL, async () => {
		let failed = true;
		const methods: string[] = [];
		await page.route(`**${shelf}`, (route) => {
			methods.push(route.request().method());
			return failed ? route.fulfill({ status: 503 }) : route.continue();
		});
		await page.goto("/imports");
		const retry = page.getByRole("button", { name: "Refresh shelf" });
		await expect(retry).toBeVisible();
		await expect(page.getByText("Loading your shelf…")).toHaveCount(0);
		failed = false;
		await retry.click();
		await expect(retry).toHaveCount(0);
		await expect(
			page
				.getByText(/Only you can see your books and cards|Imports are offline/)
				.first(),
		).toBeVisible();
		expect(methods.every((method) => method === "GET")).toBe(true);
	});
});
