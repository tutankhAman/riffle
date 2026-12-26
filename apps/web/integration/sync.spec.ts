import { test, expect, type Page } from "@playwright/test";
test("guest merge, offline replay, two browsers, deletion and sign-out", async ({
	browser,
	page,
}, info) => {
	const email = crypto.randomUUID() + "@example.com";
	const password = crypto.randomUUID();
	async function login(client: Page, create: boolean) {
		await client.goto("/#/profile");
		await client.getByLabel("Email").waitFor();
		await client.screenshot({
			path: info.outputPath((create ? "desktop" : "phone") + "-profile.png"),
			fullPage: true,
		});
		if (create)
			await client.getByRole("button", { name: "Create account" }).click();
		await client.getByLabel("Email").fill(email);
		await client.getByLabel("Password").fill(password);
		await client
			.getByRole("button", {
				name: create ? "Create account" : "Sign in",
				exact: true,
			})
			.click();
		await expect(client.getByText("Keep separate")).toBeVisible();
	}
	await page.goto("/#/source/mirror/3");
	await expect(page.getByText("¶ 3")).toBeVisible();
	const guestTab = await page.context().newPage();
	await guestTab.goto("/#/profile");
	const guestBooks = guestTab.locator(".stats").getByText("Discovered");
	await expect(guestBooks).toContainText("1");
	await login(page, true);
	await expect(page.getByText(/Guest · ledger · mirror/)).toBeVisible();
	await page.screenshot({
		mask: [page.locator("fieldset strong")],
		path: info.outputPath("merge.png"),
		fullPage: true,
	});
	await page.getByText("Merge · Keep guest positions").click();
	await page.getByRole("button", { name: "Skip", exact: true }).click();
	await expect(page.getByText("Synced", { exact: true })).toBeVisible();
	await expect(guestBooks).toContainText("0");
	await expect(
		guestTab.getByRole("heading", { name: "Guest reader" }),
	).toBeVisible();
	await guestTab.close();
	const second = await browser.newPage({
		viewport: { width: 390, height: 844 },
	});
	await login(second, false);
	await second.getByText("Keep separate").click();
	await expect(second.getByText("Synced", { exact: true })).toBeVisible();
	await second.goto("/#/book/bell");
	await expect(
		second.getByRole("link", { name: "Resume", exact: true }),
	).toHaveAttribute("href", "#/source/mirror/3");
	await second.getByRole("link", { name: "Resume", exact: true }).click();
	await expect(second.getByText("¶ 3")).toBeVisible();
	await second.goto("/#/discover/bell");
	await second.context().setOffline(true);
	await second.getByLabel("Save idea").click();
	await second.getByText("Profile", { exact: true }).click();
	await expect(second.getByText(/Saving changes|Sync paused/)).toBeVisible();
	await second.context().setOffline(false);
	await second.getByText("Sync now").click();
	await expect(second.getByText("Synced", { exact: true })).toBeVisible();
	await page.reload();
	await expect(page.locator(".stats").getByText("Saved ideas")).toContainText(
		"1",
	);
	await page.getByText("Clear all history").click();
	await page
		.getByRole("group", { name: "Confirm deletion" })
		.getByRole("button")
		.first()
		.click();
	await expect(page.locator(".stats").getByText("Discovered")).toContainText(
		"0",
	);
	await second.getByText("Sync now").click();
	await expect(second.locator(".stats").getByText("Discovered")).toContainText(
		"0",
	);
	await second.screenshot({
		mask: [second.locator("fieldset strong")],
		path: info.outputPath("account.png"),
		fullPage: true,
	});
	await second.getByText("Sign out", { exact: true }).click();
	await expect(second.getByText("Guest reader")).toBeVisible();
	await expect(second.locator(".stats").getByText("Saved ideas")).toContainText(
		"0",
	);
	await page.getByText("Delete account").click();
	await page.getByLabel("Password").fill(password);
	await page.getByText("Permanently delete account").click();
	await expect(page.getByText("Guest reader")).toBeVisible();
	await second.close();
});
test("conflicting offline changes require a choice and revoked sessions hide private data", async ({
	page,
	request,
}) => {
	const email = crypto.randomUUID() + "@example.com",
		password = crypto.randomUUID();
	await page.goto("/#/profile");
	await page.getByRole("button", { name: "Create account" }).click();
	await page.getByLabel("Email").fill(email);
	await page.getByLabel("Password").fill(password);
	await page.getByRole("button", { name: "Create account" }).click();
	await page.getByText("Keep separate").click();
	await page.getByRole("button", { name: "Skip", exact: true }).click();
	await expect(page.getByText("Synced", { exact: true })).toBeVisible();
	const origin = new URL(page.url()).origin;
	const headers = { origin };
	const login = await request.post("/api/auth/sign-in/email", {
		headers,
		data: { email, password },
	});
	expect(login.ok()).toBeTruthy();
	const initial = await (await request.get("/v1/me/library")).json();
	await page.goto("/#/discover/bell");
	await page.context().setOffline(true);
	await page.getByLabel("Save idea").click();
	await page.getByText("Profile", { exact: true }).click();
	const edit = await request.post("/v1/me/events", {
		headers,
		data: {
			owner: initial.userId,
			revision: initial.revision,
			epoch: initial.epoch,
			events: [
				{
					kind: "likes",
					key: "crow",
					enabled: true,
					version: 1,
					at: Date.now(),
					id: crypto.randomUUID(),
					visit: crypto.randomUUID(),
				},
			],
		},
	});
	expect(edit.ok()).toBeTruthy();
	await page.context().setOffline(false);
	await expect(page.getByText("Keep server edits")).toBeVisible();
	await page.getByText("Keep server edits").click();
	await expect(page.locator(".stats").getByText("Saved ideas")).toContainText(
		"0",
	);
	const revoke = await request.post("/api/auth/revoke-other-sessions", {
		headers,
		data: {},
	});
	expect(revoke.ok()).toBeTruthy();
	await page.getByText("Sync now").click();
	await expect(page.getByText("Guest reader")).toBeVisible();
});
test("withheld chapters never render their fixture source", async ({
	page,
}) => {
	await page.route("**/v1/editions/**", (r) =>
		r.fulfill({ status: 404, json: { error: "missing" } }),
	);
	await page.goto("/#/source/bell/2");
	await expect(page.getByText("Passage unavailable")).toBeVisible();
	await expect(page.locator("[data-paragraph]")).toHaveCount(0);
	await page.unroute("**/v1/editions/**");
	await page.getByRole("button", { name: "Retry" }).click();
	await expect(page.locator("#bell-2")).toBeVisible();
});

async function pendingSignIn(page: Page) {
	await page.goto("/#/profile");
	await page.getByRole("button", { name: "Create account" }).click();
	await page.getByLabel("Email").fill(crypto.randomUUID() + "@example.com");
	await page.getByLabel("Password").fill(crypto.randomUUID());
	await page.getByRole("button", { name: "Create account" }).click();
	await expect(page.getByText("Keep separate")).toBeVisible();
}
test("revoking a pending session prevents activating its account", async ({
	page,
}) => {
	await pendingSignIn(page);
	const result = await page.request.post("/api/auth/sign-out", {
		headers: { origin: new URL(page.url()).origin },
		data: {},
	});
	expect(result.ok()).toBeTruthy();
	await page.getByText("Keep separate").click();
	await expect(page.getByRole("alert")).toBeVisible();
	await expect(page.getByText("Guest reader")).toBeVisible();
	await expect(page.getByText("Sync now")).toHaveCount(0);
});
test("consenting in one tab cannot erase newer guest edits in another", async ({
	page,
}) => {
	const other = await page.context().newPage();
	await other.goto("/");
	await expect(other.getByLabel("Save idea")).toBeVisible();
	await pendingSignIn(page);
	await other.getByLabel("Save idea").click();
	await expect(other.getByLabel("Save idea")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.getByText("Merge · Keep guest positions").click();
	await expect(page.getByRole("alert")).toBeVisible();
	const saved = await page.evaluate(
		() =>
			new Promise<string[]>((resolve, reject) => {
				const open = indexedDB.open("riffle-guest");
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const read = open.result
						.transaction("activity")
						.objectStore("activity")
						.get("reader:v1");
					read.onsuccess = () => resolve(read.result?.saved ?? []);
					read.onerror = () => reject(read.error);
				};
			}),
	);
	expect(saved).toContain("crow");
	await other.close();
});
