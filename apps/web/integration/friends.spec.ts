import { expect, test, type Page } from "@playwright/test";

async function enter(page: Page, name: string) {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/library");
	if ((page.viewportSize()?.width ?? 960) < 960)
		await page.getByRole("link", { name: "Profile", exact: true }).click();
	const link = page.getByRole("link", { name: "Friends", exact: true });
	await expect(link).toBeInViewport();
	await link.click();
	await expect(page).toHaveURL(/\/friends$/);
	await expect(
		page.getByRole("heading", { name: /Read with friends/ }),
	).toBeVisible();
	await page.getByRole("button", { name: "Sign up", exact: true }).click();
	const password = crypto.randomUUID();
	await page.getByLabel("Name", { exact: true }).fill(name);
	await page.getByLabel("Email").fill(crypto.randomUUID() + "@example.com");
	await page.getByLabel("Password", { exact: true }).fill(password);
	await page.getByLabel("Confirm password", { exact: true }).fill(password);
	await page.locator('button[type="submit"]').click();
	await page.getByRole("button", { name: "Continue", exact: true }).click();
	await expect(page).toHaveURL(/\/friends$/);
	await expect(
		page.getByRole("heading", { name: "Friends", exact: true }),
	).toBeVisible();
	await expect(page.getByText("Reset demo")).toHaveCount(0);
	await page.getByRole("link", { name: "People", exact: true }).click();
	await expect(page.getByLabel("Your handle")).toBeVisible();
}

test("live Friends works from the sidebar and mobile Profile across separate accounts", async ({
	page,
	browser,
	baseURL,
}, info) => {
	const phone = await browser.newPage({
		viewport: { width: 390, height: 844 },
		baseURL: baseURL!,
	});
	try {
		await enter(page, "Hazel Lane");
		await enter(phone, "Rowan Hill");
		const handle = await phone.getByLabel("Your handle").inputValue();
		await page.getByRole("searchbox", { name: "Find readers" }).fill(handle);
		await page.getByRole("button", { name: "Add Rowan Hill" }).click();
		await expect(
			page.getByRole("button", { name: "Cancel request to Rowan Hill" }),
		).toBeVisible();
		await phone.goto("/profile");
		await expect(phone.locator(".mobile-portrait[data-pending]")).toBeVisible();
		const row = phone.getByRole("link", { name: "1 friend request" });
		const dot = row.locator(".request-dot");
		await expect(dot).toBeVisible();
		const bounds = (await row.boundingBox())!;
		const marker = (await dot.boundingBox())!;
		expect(marker.x).toBeGreaterThan(bounds.x + bounds.width * 0.8);
		expect(
			Math.abs(marker.y + marker.height / 2 - (bounds.y + bounds.height / 2)),
		).toBeLessThanOrEqual(0.5);
		await row.click();
		await phone.getByRole("button", { name: "Accept Hazel Lane" }).click();
		await expect(phone.locator(".mobile-portrait[data-pending]")).toHaveCount(
			0,
		);
		await expect(
			phone.getByRole("link", { name: /Hazel Lane/ }).first(),
		).toBeVisible();
		await phone.goto("/profile");
		await expect(phone.getByText("1 friend · See activity")).toBeVisible();
		await expect(row).toHaveCount(0);
		await phone.goto("/friends/people");
		await page.reload();
		await expect(
			page.getByRole("link", { name: /Rowan Hill/ }).first(),
		).toBeVisible();
		for (const [client, screen] of [
			[page, "desktop"],
			[phone, "phone"],
		] as const) {
			expect(
				await client.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			).toBe(true);
			await client.screenshot({
				path: info.outputPath(screen + ".png"),
				fullPage: true,
			});
			await client.goto("/friends");
			await client
				.getByRole("button", { name: "Log reading", exact: true })
				.click();
			await client.getByRole("spinbutton").fill("12");
			await client.getByRole("button", { name: "Save reading" }).click();
			await expect(
				client.getByRole("button", { name: "12 min logged" }),
			).toBeAttached();
		}
		for (const client of [page, phone]) {
			await client.goto("/friends/leaderboard");
			await expect(
				client
					.getByText(client === page ? "Rowan Hill" : "Hazel Lane", {
						exact: true,
					})
					.first(),
			).toBeVisible();
		}
		await page.getByText("Rowan Hill", { exact: true }).first().click();
		await expect(
			page.getByRole("heading", { name: "Reading activity" }),
		).toBeVisible();
		await phone.goto("/friends/people");
		await phone.getByRole("button", { name: "Manage Hazel Lane" }).click();
		await phone.getByRole("button", { name: "Block reader" }).click();
		await phone
			.getByRole("dialog", { name: "Block reader?" })
			.getByRole("button", { name: "Block reader" })
			.click();
		await expect(phone.getByText("Hazel Lane blocked.")).toBeVisible();
		await page.evaluate(() => window.dispatchEvent(new Event("focus")));
		await expect(
			page.getByRole("heading", { name: "Reader unavailable" }),
		).toBeVisible();
		await expect(page.getByText("Reading activity")).toHaveCount(0);
		await page.reload();
		await expect(
			page.getByRole("heading", { name: "Reader unavailable" }),
		).toBeVisible();
	} finally {
		await phone.close();
	}
});

test("a signed-out recipient returns to their one-use invitation after login", async ({
	request,
	page,
	browser,
	baseURL,
}) => {
	await enter(page, "Aster Lane");
	await page.getByRole("link", { name: "Invite", exact: true }).click();
	const url = await page.getByLabel("Invitation link").inputValue();
	expect(new URL(url).origin).toBe(baseURL!);
	const password = crypto.randomUUID(),
		email = crypto.randomUUID() + "@example.com";
	const registered = await request.post("/api/auth/sign-up/email", {
		headers: { origin: baseURL! },
		data: { email, password, confirmPassword: password, name: "Skye Fern" },
	});
	expect(registered.ok()).toBeTruthy();
	const recipient = await browser.newPage({
		baseURL: baseURL!,
		reducedMotion: "reduce",
	});
	try {
		await recipient.goto(url);
		await expect(
			recipient.getByText(/Log in to see who invited you/),
		).toBeVisible();
		await recipient.getByLabel("Email").fill(email);
		await recipient.getByLabel("Password", { exact: true }).fill(password);
		await recipient.locator('button[type="submit"]').click();
		await expect(recipient).toHaveURL(url);
		await recipient.getByRole("button", { name: "Accept invitation" }).click();
		await expect(
			recipient.getByRole("heading", {
				name: "You and Aster Lane are friends",
			}),
		).toBeVisible();
		await recipient.reload();
		await expect(
			recipient.getByRole("heading", { name: "Invitation unavailable" }),
		).toBeVisible();
	} finally {
		await recipient.close();
	}
});

test("Friends account forms clear the bottom bar on phones and tablets", async ({
	page,
}) => {
	await page.goto("/friends");
	await expect(page.locator(".login-card")).toBeVisible();
	await expect(page.locator(".book-sea, .login-motion")).toHaveCount(0);
	for (const viewport of [
		{ width: 320, height: 640 },
		{ width: 390, height: 844 },
		{ width: 768, height: 1024 },
		{ width: 834, height: 768 },
	]) {
		await page.setViewportSize(viewport);
		for (const name of ["Log in", "Sign up"]) {
			await page
				.getByRole("group", { name: "Account access" })
				.getByRole("button", { name })
				.click();
			await page.evaluate(() => document.fonts.ready);
			const card = await page.locator(".login-card").boundingBox();
			const nav = await page.locator(".mobile-pill").boundingBox();
			expect(card!.y + card!.height).toBeLessThan(nav!.y);
			expect(
				await page.evaluate(() => document.documentElement.scrollHeight),
			).toBe(viewport.height);
		}
	}
});

test("mobile pages start at the top and keep their last row above navigation", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	for (const viewport of [
		{ width: 390, height: 844 },
		{ width: 768, height: 1024 },
	]) {
		await page.setViewportSize(viewport);
		for (const path of ["/library", "/for-you", "/profile"]) {
			await page.goto(path);
			await expect(page.locator(".folio h1").first()).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			const panel = page.locator(".folio");
			expect((await panel.boundingBox())!.y).toBe(0);
			expect((await panel.locator("h1").first().boundingBox())!.y).toBeLessThan(
				30,
			);
			if (path === "/library")
				expect(
					await page.evaluate(() => document.documentElement.scrollHeight),
				).toBe(viewport.height);
			await page.evaluate(() =>
				window.scrollTo(0, document.documentElement.scrollHeight),
			);
			const last = await panel.locator(":scope > :last-child").boundingBox();
			const nav = await page.locator(".mobile-pill").boundingBox();
			expect(last!.y + last!.height).toBeLessThan(nav!.y);
		}
	}
});

test("a withdrawn request clears on a stale accept without a manual reload", async ({
	page,
	browser,
	baseURL,
}) => {
	const phone = await browser.newPage({
		baseURL: baseURL!,
		viewport: { width: 320, height: 640 },
	});
	try {
		await enter(page, "Ada Pine");
		await enter(phone, "Luna Leaf");
		await page
			.getByRole("searchbox", { name: "Find readers" })
			.fill(await phone.getByLabel("Your handle").inputValue());
		await phone.goto("/profile");
		await expect(phone.getByText("Find readers and share goals")).toBeVisible();
		await page.getByRole("button", { name: "Add Luna Leaf" }).click();
		const cancel = page.getByRole("button", {
			name: "Cancel request to Luna Leaf",
		});
		await expect(cancel).toBeVisible();
		await phone.evaluate(() => window.dispatchEvent(new Event("focus")));
		await phone
			.getByRole("link", { name: "1 friend request" })
			.click({ timeout: 5000 });
		const accept = phone.getByRole("button", { name: "Accept Ada Pine" });
		await expect(accept).toBeVisible();
		await cancel.click();
		await expect(cancel).toHaveCount(0);
		await accept.click();
		await expect(accept).toHaveCount(0, { timeout: 3000 });
		await expect(phone.locator(".mobile-portrait[data-pending]")).toHaveCount(
			0,
		);
	} finally {
		await phone.close();
	}
});

test("Friends recovers from an interrupted load and a dropped save", async ({
	page,
}) => {
	await enter(page, "Rose Vale");
	const journal = "**/v1/me/friends?offsetMinutes=*";
	await page.route(journal, (route) => route.abort(), { times: 1 });
	await page.goto("/friends");
	await expect(page.getByText(/Couldn’t refresh Friends/)).toBeVisible();
	await page.getByRole("button", { name: "Refresh", exact: true }).click();
	await page.getByRole("button", { name: "Log reading", exact: true }).click();
	await page.getByRole("spinbutton").fill("17");
	await page.route(journal, (route) =>
		route.request().method() === "POST" ? route.abort() : route.continue(),
	);
	const save = page.getByRole("button", { name: "Save reading" });
	await save.click();
	await expect(page.getByText(/Couldn’t confirm your change/)).toBeAttached();
	await page.unroute(journal);
	await expect(page.getByRole("spinbutton")).toHaveValue("17");
	await save.click();
	await expect(
		page.getByRole("button", { name: "17 min logged" }),
	).toBeAttached();
	await page.reload();
	await expect(
		page.getByRole("button", { name: "17 min logged" }),
	).toBeAttached();
});

test("an opted-in reader can be added without search and failed renames preserve their profile", async ({
	page,
	browser,
	baseURL,
}, info) => {
	const phone = await browser.newPage({
		baseURL: baseURL!,
		viewport: { width: 390, height: 844 },
	});
	try {
		await enter(page, "June Moss");
		await enter(phone, "Kai Lake");
		const taken = await page.getByLabel("Your handle").inputValue();
		const next = "kai_" + crypto.randomUUID().slice(0, 8);
		await phone.getByRole("link", { name: "Manage my visibility" }).click();
		const dialog = phone.getByRole("dialog", { name: "Edit profile" });
		const save = dialog.getByRole("button", { name: "Save changes" });
		const handle = dialog.getByLabel("Username", { exact: true });
		await expect(dialog.getByRole("switch")).not.toBeChecked();
		await dialog.getByRole("switch").check();
		await dialog.getByLabel("Display name").fill("Kai Rivera");
		await handle.fill(taken);
		await dialog
			.getByLabel("Profile photo")
			.setInputFiles("src/account/sleeping-tabby.webp");
		await expect(dialog.locator("canvas")).toBeVisible();
		await save.click();
		await expect(dialog.getByText(/username is taken/)).toBeVisible();
		const session = async () =>
			(await (await phone.request.get("/api/auth/get-session")).json()).user;
		expect(await session()).toMatchObject({ name: "Kai Lake", image: null });
		await handle.fill(next);
		await save.click();
		await expect(dialog).toHaveCount(0);
		await expect(phone.locator(".journal-meta")).toHaveText("@" + next);
		const updated = await session();
		expect(updated.name).toBe("Kai Rivera");
		expect(updated.image).toMatch(/^\/v1\/me\/photo/);
		expect((await phone.request.get(updated.image)).ok()).toBe(true);
		await page.reload();
		const add = page.getByRole("button", { name: "Add Kai Rivera" });
		const more = page.getByRole("button", { name: "See more readers" });
		await expect(
			page.getByRole("heading", { name: "Suggested readers" }),
		).toBeVisible();
		await expect(
			page.getByRole("searchbox", { name: "Find readers" }),
		).toHaveValue("");
		await expect(
			page
				.locator("#suggestions-title")
				.locator("..")
				.getByRole("button", { name: /^Add / })
				.first(),
		).toBeVisible();
		for (let i = 0; i < 4 && !(await add.count()) && (await more.count()); i++)
			await more.click();
		await expect(add).toBeVisible();
		await page.screenshot({
			path: info.outputPath("suggestions.png"),
			fullPage: true,
		});
		await page.getByRole("button", { name: "View Kai Rivera" }).click();
		const preview = page.getByRole("dialog", { name: "Reader profile" });
		await expect(preview).toContainText("@" + next);
		await preview.getByRole("button", { name: "Send friend request" }).click();
		await expect(
			page.getByRole("button", { name: "Cancel request to Kai Rivera" }),
		).toBeVisible();
		await phone.goto("/friends/people?requests");
		await phone.getByRole("button", { name: "Accept June Moss" }).click();
		await expect(
			phone.getByRole("link", { name: /June Moss/ }).first(),
		).toBeVisible();
		await phone.goto("/profile?edit");
		await expect(dialog.getByRole("switch")).toBeChecked();
		await dialog.getByRole("switch").uncheck();
		await handle.fill(next + "_2");
		await save.click();
		await expect(dialog).toHaveCount(0);
		await phone.reload();
		await expect(phone.locator(".journal-meta")).toHaveText("@" + next + "_2");
		expect((await session()).image).toBe(updated.image);
		await page.reload();
		await expect(
			page.getByRole("link", { name: /Kai Rivera/ }).first(),
		).toContainText("@" + next + "_2");
	} finally {
		await phone.close();
	}
});
