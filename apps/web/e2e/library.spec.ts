import { expect, test } from "@playwright/test";

test("onboarding tunes discovery without liking samples", async ({
	page,
}, info) => {
	await page.goto("/");
	await page.getByText("Choose interests").click();
	await page.getByText("Psychology").click();
	await page.getByText("Money and business").click();
	await page.getByText("Hindi").click();
	await page.getByText("Show samples").click();
	await page.getByText("Pass").click();
	await page.getByText("Pass").click();
	await page.getByText("More like this").click();
	await page.screenshot({
		path: info.outputPath("interests.png"),
		fullPage: info.project.name === "desktop",
	});
	await page.getByText("Show my feed").click();
	await expect(
		page.getByRole("link", { name: "Open the ledger" }),
	).toBeVisible();
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await page.getByText("Liked", { exact: true }).click();
	await expect(page.getByText(/No books here/)).toBeVisible();
	await page.getByLabel("Preferences").click();
	await expect(page.getByText("Prefer Hindi")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.getByText("Edit interests").click();
	await page.getByText("Fiction", { exact: true }).click();
	await page.getByText("Save interests").click();
	await expect(page).toHaveURL(/discover\/bell$/);
});

test("only active books persist, and removing history preserves explicit signals", async ({
	page,
}, info) => {
	await page.goto("/");
	await page.getByText("Choose interests").click();
	await page.getByText("Skip", { exact: true }).click();
	await page.getByLabel("Next story").click();
	await page.getByLabel("Save idea").click();
	await page.getByLabel("Like book").click();
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await page.reload();
	await expect(page.locator(".shelf")).toHaveCount(2);
	await expect(page.getByText("The Lightkeeper’s Ledger")).toHaveCount(0);
	await page.screenshot({
		path: info.outputPath("library.png"),
		fullPage: info.project.name === "desktop",
	});
	await page
		.locator(".shelf")
		.filter({ hasText: "Field Guide" })
		.getByText("Remove history")
		.click();
	await page.getByText("Confirm removal").click();
	await expect(
		page.getByRole("group", { name: "Confirm deletion" }),
	).toHaveCount(0);
	await page.getByText("Discovered", { exact: true }).click();
	await expect(page.locator(".shelf")).toHaveCount(1);
	await page.getByText("Liked", { exact: true }).click();
	await expect(page.getByText(/Field Guide/)).toBeVisible();
	await page.getByText("Saved", { exact: true }).click();
	await expect(page.getByText("Unsave")).toBeVisible();
	await page.getByText("Profile").click();
	await page.getByText("Clear all history").click();
	await page.getByText("Confirm removal").click();
	await expect(
		page.getByRole("group", { name: "Confirm deletion" }),
	).toHaveCount(0);
	await page.reload();
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await page.getByText("Discovered", { exact: true }).click();
	await expect(page.locator(".shelf")).toHaveCount(0);
	await page.getByText("Saved", { exact: true }).click();
	await expect(page.getByText(/Field Guide/)).toBeVisible();
});

test("test account preview requires consent and isolates guest data", async ({
	page,
}) => {
	await page.goto("/");
	await page.getByLabel("Save idea").click();
	await page.getByText("Profile").click();
	await page.getByText("Preview a test account").click();
	await page.getByText("Keep separate").click();
	await expect(
		page.getByRole("heading", { name: "Local test account" }),
	).toBeVisible();
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await expect(page.getByText(/No books here/)).toBeVisible();
	await page.getByText("Profile").click();
	await page.getByText("Sign out of test account").click();
	await page.getByText("Preview a test account").click();
	await page.getByText(/Keep guest choices/).click();
	await expect(
		page.getByRole("heading", { name: "Local test account" }),
	).toBeVisible();
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await expect(page.getByText("The Crow and the Pitcher")).toBeVisible();
	await page.getByText("Profile").click();
	await page.getByText("Sign out of test account").click();
	await expect(
		page.getByRole("heading", { name: "Guest reader" }),
	).toBeVisible();
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await expect(page.getByText(/No books here/)).toBeVisible();
});
test("active original reading creates a current read and genre breakdown", async ({
	page,
}, info) => {
	await page.goto("/#/source/bell/2");
	await expect(page.getByText("¶ 2")).toBeVisible();
	await expect
		.poll(
			() =>
				page.evaluate(async () => {
					const store = await new Promise<IDBDatabase>((resolve, reject) => {
						const request = indexedDB.open("riffle-guest");
						request.onsuccess = () => resolve(request.result);
						request.onerror = () => reject(request.error);
					});
					try {
						return await new Promise<boolean>((resolve) => {
							const request = store
								.transaction("activity")
								.objectStore("activity")
								.get("reader:v1");
							request.onsuccess = () =>
								resolve(
									request.result?.history?.ledger?.seen?.includes("bell:2") ===
										true,
								);
						});
					} finally {
						store.close();
					}
				}),
			{ timeout: 8000 },
		)
		.toBe(true);
	await page.goto("/#/profile");
	await expect(page.getByText("Mystery and thriller")).toBeVisible();
	await page.screenshot({
		path: info.outputPath("profile.png"),
		fullPage: info.project.name === "desktop",
	});
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await page.getByText("Current", { exact: true }).click();
	await expect(page.getByText(/The Lightkeeper/)).toBeVisible();
	await expect(page.getByText(/0 \/ 3 ideas/)).toBeVisible();
});
