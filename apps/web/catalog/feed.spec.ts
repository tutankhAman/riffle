import { expect, test } from "@playwright/test";

test("prepared swipes, language, passage and Back retain the same idea", async ({
	page,
}, info) => {
	const requests: string[] = [];
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	page.on("request", (r) => {
		if (r.url().includes("/v1/")) requests.push(new URL(r.url()).pathname);
	});
	const save = async (name: string) => {
		if (process.env.RIFFLE_RECORD)
			await page.screenshot({ path: info.outputPath(name + ".png") });
	};
	await page.goto("/");
	const current = page.locator('[data-active="true"]');
	await expect(current.locator("h1")).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	await save("discover");
	const blocking = () =>
		requests.filter((path) => !path.startsWith("/v1/audio/")).length;
	const before = blocking();
	const first = await current.locator("h1").textContent();
	const next = page.getByRole("button", { name: "Next story" });
	await next.click();
	await expect(current.locator("h1")).not.toHaveText(first!);
	expect(blocking()).toBe(before);
	const opening = await current.locator(".setup").innerText();
	const link = await current.locator('[href^="#/read/"]').getAttribute("href");
	await current.getByRole("button", { name: "Save idea" }).click();
	await current.getByRole("button", { name: "Like book" }).click();
	await current.getByRole("button", { name: "Card settings" }).click();
	await current.getByLabel("Card language").selectOption("hi");
	await page.keyboard.press("Escape");
	await expect(current.locator("h1")).toHaveAttribute("lang", "hi");
	await save("hindi");
	await current.locator('[href^="#/read/"]').click();
	await expect(page.locator(".prepared-answer")).toBeVisible();
	await expect(page.locator(".prepared-opening")).toHaveCount(0);
	await page.getByRole("button", { name: "Intro in English" }).click();
	await expect(page.locator(".prepared-opening")).toHaveText(opening);
	await page.getByRole("button", { name: "भूमिका हिन्दी में" }).click();
	await save("read");
	await page.goBack();
	await expect(current.locator('[href^="#/read/"]')).toHaveAttribute(
		"href",
		link!,
	);
	await current.locator('[href^="#/book/"]').click();
	await expect(page.locator(".chapters li")).toHaveCount(30);
	await save("book");
	await page.locator(".chapters a").first().click();
	await expect(page.locator(".mode-bar")).toBeVisible();
	await page.getByText("Return to discovery").click();
	await expect(current.locator('[href^="#/read/"]')).toHaveAttribute(
		"href",
		link!,
	);
	await page.reload();
	await expect(current.locator('[href^="#/read/"]')).toHaveAttribute(
		"href",
		link!,
	);
	expect(errors).toEqual([]);
	console.log("Request trace", requests.join(","));
});
test("page continuation prefetches once, retries safely and keeps swipes usable", async ({
	page,
}) => {
	const batches: string[] = [];
	await page.route("**/v1/feed", async (route) => {
		const body = route.request().postDataJSON();
		expect(body.history).toBeUndefined();
		batches.push(body.requestId);
		if (batches.length === 2) return route.abort();
		await route.continue();
	});
	await page.goto("/");
	const current = page.locator('[data-active="true"] h1');
	await expect(current).toBeVisible();
	const titles = new Set();
	for (let i = 0; i < 17; i++) {
		const title = await current.textContent();
		titles.add(title);
		if (i === 10) {
			await page.getByRole("button", { name: "Retry feed" }).click();
			await expect.poll(() => batches.length).toBe(3);
			expect(batches[2]).toBe(batches[1]);
		}
		await page.getByRole("button", { name: "Next story" }).click();
		await expect(current).not.toHaveText(title!);
	}
	expect(titles.size).toBe(17);
});

test("later pages follow their cursors and preserve the active card across cache eviction", async ({
	page,
}) => {
	const deliveries: import("@playwright/test").Response[] = [];
	page.on("response", (response) => {
		if (new URL(response.url()).pathname === "/v1/feed")
			deliveries.push(response);
	});
	await page.goto("/");
	const active = page.locator('[data-active="true"]');
	const read = active.locator('a[href^="#/read/"]');
	const next = page.getByRole("button", { name: "Next story" });
	await expect(read).toBeVisible();
	await active.getByRole("button", { name: "Like book" }).click();
	const ids: string[] = [];
	const requests = new Set<string>();
	let session: string | undefined;
	let cursor: string | undefined;
	// The sixth 15-card page evicts the first page from the 75-card window.
	for (let index = 0; index <= 75; index++) {
		if (index % 15 === 0) {
			const count = index / 15 + 1;
			await expect.poll(() => deliveries.length).toBe(count);
			const response = deliveries[count - 1]!;
			expect(response.status()).toBe(200);
			const body = response.request().postDataJSON();
			expect(body.cursor).toBe(cursor);
			expect(body.history).toBeUndefined();
			expect(body.likes).toHaveLength(index === 0 ? 0 : 1);
			expect(requests.has(body.requestId)).toBe(false);
			requests.add(body.requestId);
			const result = await response.json();
			session ??= result.session;
			expect(result.session).toBe(session);
			expect(result.cards).toHaveLength(15);
			expect(result.cursor).toBeTruthy();
			cursor = result.cursor;
			for (const card of result.cards) ids.push(card.id);
			expect(new Set(ids).size).toBe(ids.length);
		}
		await expect(read).toHaveAttribute("href", "#/read/" + ids[index]);
		if (index < 75) await next.click();
	}
	await page.getByRole("button", { name: "Previous story" }).click();
	await expect(read).toHaveAttribute("href", "#/read/" + ids[74]);
	expect(deliveries).toHaveLength(6);
});

test("editing interests starts a fresh selection in the chosen language at the current idea", async ({
	page,
}) => {
	await page.goto("/");
	const active = page.locator('[data-active="true"]');
	const read = active.locator('a[href^="#/read/"]');
	async function interests() {
		await page.getByRole("link", { name: "Preferences" }).click();
		await page.getByRole("link", { name: "Edit interests" }).click();
	}
	await interests();
	const genre = page.getByRole("button", { name: "Psychology" });
	await genre.click();
	await page.getByRole("button", { name: "Hindi", exact: true }).click();
	const first = page.waitForResponse("**/v1/feed");
	await page.getByRole("button", { name: "Show my feed" }).click();
	const initial = await first;
	expect(initial.request().postDataJSON()).toMatchObject({
		genres: ["Psychology"],
		locale: "hi",
	});
	await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
	await page.getByRole("button", { name: "Next story" }).click();
	const anchor = await read.getAttribute("href");
	await interests();
	await expect(genre).toHaveAttribute("aria-pressed", "true");
	await genre.click();
	await page.getByRole("button", { name: "Science and curiosity" }).click();
	await page.getByRole("button", { name: "English", exact: true }).click();
	const changed = page.waitForResponse("**/v1/feed");
	await page.getByRole("button", { name: "Save interests" }).click();
	const fresh = await changed;
	const body = fresh.request().postDataJSON();
	expect(body).toMatchObject({
		genres: ["Science and curiosity"],
		locale: "en",
	});
	expect(body.cursor).toBeUndefined();
	expect((await fresh.json()).session).not.toBe((await initial.json()).session);
	await expect(read).toHaveAttribute("href", anchor!);
	await expect(active.locator("h1")).toHaveAttribute("lang", "en");
});

test("Book Mode stops at its final chapter and returns to the mixed anchor", async ({
	page,
}) => {
	await page.goto("/");
	const active = page.locator('[data-active="true"]');
	const read = active.locator('a[href^="#/read/"]');
	const next = page.getByRole("button", { name: "Next story" });
	await next.click();
	const mixed = await read.getAttribute("href");
	await active.locator('a[href^="#/book/"]').click();
	const chapters = page.locator(".chapters a");
	await expect(chapters).toHaveCount(30);
	const last = await chapters.last().getAttribute("href");
	await chapters.nth(28).click();
	await expect(page.locator(".mode-bar")).toBeVisible();
	const loads: string[] = [];
	page.on("request", (r) => {
		if (r.url().endsWith("/text")) loads.push(r.url());
	});
	await next.click();
	await expect(page.locator(".pager")).toContainText("30 / 30 · End");
	await expect(next).toBeDisabled();
	expect(loads).toEqual([]);
	await page.keyboard.press("ArrowDown");
	await expect(read).toHaveAttribute(
		"href",
		last!.replace("#/mode/", "#/read/"),
	);
	await expect(
		page.getByRole("link", { name: "Return to discovery" }),
	).toHaveAttribute("href", mixed!.replace("#/read/", "#/discover/"));
	await page.getByRole("link", { name: "Return to discovery" }).click();
	await expect(read).toHaveAttribute("href", mixed!);
});
