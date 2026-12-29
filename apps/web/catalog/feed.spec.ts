import { nextStory, preferences } from "../e2e/navigation";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
	const dismiss = page.getByRole("button", { name: "Continue as guest" });
	await page.addLocatorHandler(dismiss, () => dismiss.click());
});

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
	const directory = page.waitForResponse("**/v1/directory");
	await page.goto("/");
	const current = page.locator('[data-active="true"]');
	await expect(current.locator("h1")).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	await save("discover");
	const blocking = () =>
		requests.filter((path) => !path.startsWith("/v1/audio/")).length;
	const before = blocking();
	const first = await current.locator("h1").textContent();

	await nextStory(page);
	await expect(current.locator("h1")).not.toHaveText(first!);
	expect(blocking()).toBe(before);

	const link = await current.locator('[href^="/read/"]').getAttribute("href");
	await current.getByRole("button", { name: "Save idea" }).click();
	await current.getByRole("button", { name: "Like idea" }).click();
	await current.getByRole("button", { name: "Card settings" }).click();
	await current.getByLabel("Card language").click();
	await current
		.getByLabel("Choose language")
		.getByRole("button", { name: "हिन्दी" })
		.click();
	await page.keyboard.press("Escape");
	await expect(current.locator("h1")).toHaveAttribute("lang", "hi");
	await save("hindi");
	await current.locator('[href^="/read/"]').click();
	await expect(page.locator(".volume-text")).toHaveAttribute("lang", "en");
	await expect(page.locator(".prepared-answer")).toHaveCount(0);
	await save("read");
	await page.goBack();
	await expect(current.locator('[href^="/read/"]')).toHaveAttribute(
		"href",
		link!,
	);
	await current.locator('[href^="/book/"]:visible').click();
	const groups: { items: { id: string }[] }[] = await (await directory).json();
	const edition = groups.find((group) =>
		group.items.some((item) => "/read/" + item.id === link),
	);
	expect(edition).toBeDefined();
	await expect(page.locator(".chapters li")).toHaveCount(edition!.items.length);
	await save("book");
	await page.locator(".chapters a").first().click();
	await expect(page.locator(".mode-bar")).toBeVisible();
	await page.getByText("Return to discovery").click();
	await expect(current.locator('[href^="/read/"]')).toHaveAttribute(
		"href",
		link!,
	);
	await page.reload();
	await expect(current.locator('[href^="/read/"]')).toHaveAttribute(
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
		await nextStory(page);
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
	const read = active.locator('a[href^="/read/"]');

	await expect(read).toBeVisible();
	await active.getByRole("button", { name: "Like idea" }).click();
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
		await expect(read).toHaveAttribute("href", "/read/" + ids[index]);
		if (index < 75) await nextStory(page);
	}
	await nextStory(page, true);
	await expect(read).toHaveAttribute("href", "/read/" + ids[74]);
	expect(deliveries).toHaveLength(6);
});

test("editing interests starts a fresh selection in the chosen language at the current idea", async ({
	page,
}) => {
	await page.goto("/");
	const active = page.locator('[data-active="true"]');
	const read = active.locator('a[href^="/read/"]');
	async function interests() {
		await preferences(page);
		await page.getByRole("link", { name: "Edit interests" }).click();
	}
	await interests();
	const genre = page.getByRole("button", { name: "Psychology" });
	await genre.click();
	await page
		.getByRole("button", { name: "Hindi narration", exact: true })
		.click();
	const first = page.waitForResponse("**/v1/feed");
	await page.getByRole("button", { name: "Show my feed" }).click();
	const initial = await first;
	expect(initial.request().postDataJSON()).toMatchObject({
		genres: ["Psychology"],
		locale: "hi",
	});
	await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
	await nextStory(page);
	const anchor = await read.getAttribute("href");
	await interests();
	await expect(genre).toHaveAttribute("aria-pressed", "true");
	await genre.click();
	await page.getByRole("button", { name: "Science and curiosity" }).click();
	await page
		.getByRole("button", { name: "English narration", exact: true })
		.click();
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
	const read = active.locator('a[href^="/read/"]');
	const next = page.getByLabel("Next story");
	await nextStory(page);
	const mixed = await read.getAttribute("href");
	await active.locator('a[href^="/book/"]:visible').click();
	const chapters = page.locator(".chapters a");
	await expect(chapters.first()).toBeVisible();
	const count = await chapters.count();
	expect(count).toBeGreaterThan(1);
	const last = await chapters.last().getAttribute("href");
	await chapters.nth(count - 2).click();
	await expect(page.locator(".mode-bar")).toBeVisible();
	const loads: string[] = [];
	page.on("request", (r) => {
		if (r.url().endsWith("/text")) loads.push(r.url());
	});
	await nextStory(page);
	await expect(page.locator(".pager .feed-status")).toHaveText("End");
	await expect(next).toBeDisabled();
	expect(loads).toEqual([]);
	await page.keyboard.press("ArrowDown");
	await expect(read).toHaveAttribute("href", last!.replace("/mode/", "/read/"));
	await expect(
		page.getByRole("link", { name: "Return to discovery" }),
	).toHaveAttribute("href", mixed!.replace("/read/", "/discover/"));
	await page.getByRole("link", { name: "Return to discovery" }).click();
	await expect(read).toHaveAttribute("href", mixed!);
});

test("a fresh visit overlaps public metadata and identity, and remembers only visible cards", async ({
	page,
}) => {
	let release!: () => void;
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	let directories = 0;
	await page.route("**/v1/directory", async (route) => {
		directories++;
		await held;
		await route.continue();
	});
	const identity = page.waitForResponse("**/api/auth/get-session");
	const first = page.waitForResponse("**/v1/feed");
	await page.goto("/", { waitUntil: "domcontentloaded" });
	try {
		expect((await identity).ok()).toBe(true);
		expect(directories).toBe(1);
	} finally {
		release();
	}
	const batch = await (await first).json();
	const link = page.locator('[data-active=true] a[href^="/read/"]');
	await expect(link).toHaveAttribute("href", "/read/" + batch.cards[0].id);
	await nextStory(page);
	await expect(link).toHaveAttribute("href", "/read/" + batch.cards[1].id);
	// Navigation can destroy the tab before the asynchronous guest write
	// commits. Check persistence before starting the next browser session.
	await expect
		.poll(async () => {
			const state = await page.context().storageState({ indexedDB: true });
			return JSON.stringify(state.origins);
		})
		.toContain(batch.cards[1].id);
	const next = page.waitForResponse("**/v1/feed");
	await page.goto("/");
	const result = await next;
	expect(result.request().postDataJSON().recent).toEqual(
		batch.cards.slice(0, 2).map((card: { id: string }) => card.id),
	);
	const ids = (await result.json()).cards.map(
		(card: { id: string }) => card.id,
	);
	expect(ids).not.toContain(batch.cards[0].id);
	expect(ids).not.toContain(batch.cards[1].id);
	expect(ids).toContain(batch.cards[2].id);
	await expect(link).toHaveAttribute("href", "/read/" + ids[0]);
	expect(directories).toBe(2);
});

test("expired cursors recover once without disturbing the active card", async ({
	page,
}) => {
	const requests: boolean[] = [];
	await page.route("**/v1/feed", async (route) => {
		requests.push(Boolean(route.request().postDataJSON().cursor));
		if (requests.length === 2)
			return route.fulfill({ status: 409, json: { error: "stale_cursor" } });
		await route.continue();
	});
	await page.goto("/");
	const link = page.locator('[data-active=true] a[href^="/read/"]');
	await expect(link).toBeVisible();
	for (let i = 0; i < 10; i++) await nextStory(page);
	const href = await link.getAttribute("href");
	await expect.poll(() => requests).toEqual([false, true, false]);
	await expect(page.getByRole("button", { name: "Retry feed" })).toHaveCount(0);
	await expect(link).toHaveAttribute("href", href!);
});

test("exhausting a tiny mix offers an intentional new cycle", async ({
	page,
}) => {
	let requests = 0;
	await page.route("**/v1/feed", async (route) => {
		requests++;
		const response = await route.fetch();
		const body = await response.json();
		await route.fulfill({
			response,
			json: { ...body, cards: body.cards.slice(0, 2), cursor: null },
		});
	});
	await page.goto("/");
	const link = page.locator('[data-active=true] a[href^="/read/"]');
	await expect(link).toBeVisible();
	await nextStory(page);
	const previous = await link.getAttribute("href");
	await page.getByRole("button", { name: "Revisit cards" }).click();
	await expect(link).toBeVisible();
	await expect(link).not.toHaveAttribute("href", previous!);
	expect(requests).toBe(2);
});

test("a first visit can open a sample when the feed fails", async ({
	page,
}) => {
	await page.route("**/v1/feed", (r) =>
		r.fulfill({ status: 503, json: { error: "unavailable" } }),
	);
	await page.goto("/");
	await expect(
		page.getByRole("heading", { name: "Reading paused" }),
	).toBeVisible();
	await page
		.getByRole("link", { name: "Read a sample" })
		.click({ timeout: 3000 });
	await expect(page.locator(".volume-text")).toBeVisible();
	await expect(page.locator('[data-volume="0"]')).toBeInViewport();
});
