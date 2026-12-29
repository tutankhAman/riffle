import { expect, type Page, test } from "@playwright/test";

test("guest merge, offline replay, two browsers, deletion and sign-out", async ({
	browser,
	page,
}, info) => {
	const email = crypto.randomUUID() + "@example.com";
	const password = crypto.randomUUID();
	async function login(client: Page, create: boolean) {
		await client.goto("/profile");
		await client.getByRole("link", { name: "Log in or sign up" }).click();
		await client.getByLabel("Email").waitFor();
		await client.screenshot({
			path: info.outputPath((create ? "desktop" : "phone") + "-profile.png"),
			fullPage: true,
		});
		if (create) await client.getByRole("button", { name: "Sign up" }).click();
		if (create) {
			await client.getByLabel("Name", { exact: true }).fill("Mira Patel");
			await client
				.getByLabel("Confirm password", { exact: true })
				.fill(password);
		}
		await client.getByLabel("Email").fill(email);
		await client.getByLabel("Password", { exact: true }).fill(password);
		await client.locator('button[type="submit"]').click();
		if (create)
			await expect(client.getByText("Let’s get you started")).toBeVisible();
		else await expect(client).toHaveURL(/\/discover/);
	}
	await page.goto("/source/mirror/3");
	await expect(page.getByText("¶ 3")).toBeVisible();
	const guestTab = await page.context().newPage();
	await guestTab.goto("/profile");
	const guestBooks = guestTab.locator(".stats").getByText("Discovered");
	await expect(guestBooks).toContainText("1");
	await login(page, true);
	await expect(page.getByLabel("Bring my guest library")).not.toBeChecked();
	await page.screenshot({
		mask: [page.locator("fieldset strong")],
		path: info.outputPath("merge.png"),
		fullPage: true,
	});
	await page.getByLabel("Bring my guest library").check();
	await page.getByRole("button", { name: "Continue", exact: true }).click();
	await expect(page).toHaveURL(/\/discover/);
	await page.locator(".welcome-quote").waitFor({ state: "detached" });
	await page.goto("/profile");
	await expect(page.getByText("Synced", { exact: true })).toBeVisible();
	await expect(page.locator(".side-profile")).toContainText("Mira Patel");
	await expect(guestBooks).toContainText("0");
	await expect(
		guestTab.getByRole("heading", { name: "Guest reader" }),
	).toBeVisible();
	await guestTab.close();
	const second = await browser.newPage({
		viewport: { width: 390, height: 844 },
	});
	await login(second, false);
	await second.locator(".login-loader").waitFor({ state: "detached" });
	await second.goto("/profile");
	await expect(second.getByText("Synced", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Edit profile" }).click();
	await page.getByLabel("Display name").fill("Mira Lane");
	await page.getByRole("button", { name: "Save changes" }).click();
	await expect(page.getByRole("heading", { name: "Mira Lane" })).toBeVisible();
	await second.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect(
		second.getByRole("heading", { name: "Mira Lane" }),
	).toBeVisible();
	await second.goto("/book/bell");
	await expect(
		second.getByRole("link", { name: "Resume", exact: true }),
	).toHaveAttribute("href", "/source/mirror/3");
	await second.getByRole("link", { name: "Resume", exact: true }).click();
	await expect(second.getByText("¶ 3")).toBeVisible();
	await Promise.all([
		second.waitForResponse("**/fixtures/next.json"),
		second.goto("/discover/bell"),
	]);
	await second.context().setOffline(true);
	await second.getByLabel("Save idea").click();
	await second.getByLabel("Like idea").click();
	await second.getByRole("link", { name: "Profile", exact: true }).click();
	await expect(second.getByText(/Saving changes|Sync paused/)).toBeVisible();
	await second.context().setOffline(false);
	await expect(second.getByText("Sync now")).toHaveCount(0);
	await expect(second.getByText("Synced", { exact: true })).toBeVisible();
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect(page.locator(".stats").getByText("Saved ideas")).toContainText(
		"1",
	);
	const sections = page.getByRole("navigation", { name: "Profile sections" });
	await sections.getByText("Liked").click();
	await expect(page.locator(".journal-card")).toHaveAttribute(
		"href",
		"/discover/bell",
	);
	await sections.getByText("Saved").click();
	await expect(page.locator(".journal-card")).toHaveAttribute(
		"href",
		"/discover/bell",
	);
	await sections.getByText("Overview").click();
	await page.getByText("Clear all history").click();
	await page
		.getByRole("group", { name: "Confirm deletion" })
		.getByRole("button")
		.first()
		.click();
	await expect(page.locator(".stats").getByText("Discovered")).toContainText(
		"0",
	);
	await second.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect(second.locator(".stats").getByText("Discovered")).toContainText(
		"0",
	);
	await expect
		.poll(() =>
			second
				.locator(".circle-main img")
				.evaluate((image: HTMLImageElement) => image.naturalWidth),
		)
		.toBeGreaterThan(0);
	await second.screenshot({
		mask: [second.locator("fieldset strong")],
		path: info.outputPath("account.png"),
		fullPage: true,
	});
	await second.getByText("Sign out", { exact: true }).click();
	await expect(
		second.getByRole("heading", { name: "Guest reader" }),
	).toBeVisible();
	await expect(second.locator(".stats").getByText("Saved ideas")).toContainText(
		"0",
	);
	await page.getByText("Delete account").click();
	await page.getByLabel("Password", { exact: true }).fill(password);
	await page.getByText("Permanently delete account").click();
	await expect(
		page.getByRole("heading", { name: "Guest reader" }),
	).toBeVisible();
	await second.close();
});
test("conflicting offline changes require a choice and revoked sessions hide private data", async ({
	page,
	request,
}) => {
	const email = crypto.randomUUID() + "@example.com",
		password = crypto.randomUUID();
	await page.goto("/profile");
	await page.getByRole("link", { name: "Log in or sign up" }).click();
	await page.getByRole("button", { name: "Sign up" }).click();
	await page.getByLabel("Name", { exact: true }).fill("Mira Patel");
	await page.getByLabel("Confirm password", { exact: true }).fill(password);
	await page.getByLabel("Email").fill(email);
	await page.getByLabel("Password", { exact: true }).fill(password);
	await page.getByRole("button", { name: "Create account" }).click();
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
	await page.goto("/discover/bell");
	await expect(page.getByLabel("Save idea")).toBeVisible();
	await page.context().setOffline(true);
	await page.getByLabel("Save idea").click();
	await page.getByRole("link", { name: "Profile", exact: true }).click();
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
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect(
		page.getByRole("heading", { name: "Guest reader" }),
	).toBeVisible();
});
test("withheld chapters never render their fixture source", async ({
	page,
}) => {
	await page.route("**/v1/editions/**", (r) =>
		r.fulfill({ status: 404, json: { error: "missing" } }),
	);
	await page.goto("/source/bell/2");
	await expect(page.getByText("Passage unavailable")).toBeVisible();
	await expect(page.locator("[data-paragraph]")).toHaveCount(0);
	await page.unroute("**/v1/editions/**");
	await page.getByRole("button", { name: "Retry" }).click();
	await expect(page.locator("#bell-2")).toBeVisible();
});

async function pendingSignIn(page: Page) {
	const password = crypto.randomUUID();
	await page.goto("/profile");
	await page.getByRole("link", { name: "Log in or sign up" }).click();
	await page.getByRole("button", { name: "Sign up" }).click();
	await page.getByLabel("Name", { exact: true }).fill("Mira Patel");
	await page.getByLabel("Confirm password", { exact: true }).fill(password);
	await page.getByLabel("Email").fill(crypto.randomUUID() + "@example.com");
	await page.getByLabel("Password", { exact: true }).fill(password);
	await page.getByRole("button", { name: "Create account" }).click();
	await expect(page.getByText("Let’s get you started")).toBeVisible();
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
	await page.getByText("Skip", { exact: true }).click();
	await expect(page.getByRole("alert")).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Let’s get you started" }),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Sign out", exact: true }),
	).toHaveCount(0);
});
test("consenting in one tab cannot erase newer guest edits in another", async ({
	page,
}) => {
	const other = await page.context().newPage();
	await other.goto("/");
	await expect(other.getByLabel("Save idea")).toBeVisible();
	await page.goto("/source/mirror/3");
	await expect(page.getByText("¶ 3")).toBeVisible();
	await pendingSignIn(page);
	await other.getByLabel("Save idea").click();
	await expect(other.getByLabel("Save idea")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.getByLabel("Bring my guest library").check();
	await page.getByRole("button", { name: "Continue", exact: true }).click();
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

test("a lost save acknowledgement retries automatically and updates an open sibling tab", async ({
	page,
}) => {
	await pendingSignIn(page);
	await page.getByRole("button", { name: "Skip", exact: true }).click();
	await expect(page.getByText("Synced", { exact: true })).toBeVisible();
	const sibling = await page.context().newPage();
	try {
		await sibling.goto("/profile");
		const saved = sibling.locator(".stats").getByText("Saved ideas");
		await expect(saved).toContainText("0");
		const attempts: string[] = [];
		await page.route("**/v1/me/events", async (route) => {
			const edit = route
				.request()
				.postDataJSON()
				.events.find((event: { kind: string }) => event.kind === "saved");
			if (!edit) return route.continue();
			attempts.push(edit.id);
			if (attempts.length !== 1) return route.continue();
			const committed = await route.fetch();
			expect(committed.ok()).toBeTruthy();
			await route.abort();
		});
		await page.goto("/discover/bell");
		await page.getByLabel("Save idea").click();
		await expect(saved).toContainText("1");
		expect(attempts).toHaveLength(2);
		expect(attempts[1]).toBe(attempts[0]);
		await page.goto("/profile");
		await expect(page.getByText("Synced", { exact: true })).toBeVisible();
		await expect(page.locator(".stats").getByText("Saved ideas")).toContainText(
			"1",
		);
	} finally {
		await sibling.close();
	}
});

test("a reload after a lost acknowledgement keeps the saved idea without a false conflict", async ({
	page,
}) => {
	await pendingSignIn(page);
	await page.getByRole("button", { name: "Skip", exact: true }).click();
	await expect(page.getByText("Synced", { exact: true })).toBeVisible();
	await page.goto("/discover/bell");
	await page.route("**/v1/me/events", async (route) => {
		const save = route
			.request()
			.postDataJSON()
			.events.some((event: { kind: string }) => event.kind === "saved");
		if (!save) return route.continue();
		const result = await route.fetch();
		expect(result.ok()).toBeTruthy();
		await route.abort();
	});
	const lost = page.waitForEvent("requestfailed", (req) =>
		req.url().endsWith("/v1/me/events"),
	);
	await page.getByLabel("Save idea").click();
	await lost;
	await page.unroute("**/v1/me/events");
	await page.goto("/profile");
	await expect(page.getByText("Synced", { exact: true })).toBeVisible();
	await expect(page.locator(".stats").getByText("Saved ideas")).toContainText(
		"1",
	);
	await expect(page.getByText("Keep server edits")).toHaveCount(0);
});

test("missing desktop panels leave the current card and Profile usable", async ({
	page,
}) => {
	const failed = page.waitForEvent("requestfailed", (r) =>
		r.url().includes("/assets/DiscoverAside-"),
	);
	await page.route("**/assets/DiscoverAside-*.js", (r) =>
		r.abort("internetdisconnected"),
	);
	await page.goto("/discover/bell");
	await failed;
	await page.getByLabel("Save idea").click();
	await expect(page.getByLabel("Save idea")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.getByRole("link", { name: "Profile", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "Guest reader" }),
	).toBeVisible();
});
