import { expect, test, type Page } from "@playwright/test";

const editions = "**/v1/editions/**";

async function firstCard(page: Page) {
	const feed = page.waitForResponse("**/v1/feed");
	await page.goto("/");
	const { cards } = await (await feed).json();
	const { id, reveal } = cards[0];
	const active = page.locator('[data-active="true"]');
	await expect(active.locator("h1")).toBeVisible();
	await expect(active.locator('a[href^="/read/"]')).toHaveAttribute(
		"href",
		"/read/" + id,
	);
	await page.evaluate(() => document.fonts.ready);
	return {
		reveal,
		answer: page.locator(".prepared-answer"),
		original: page.locator("[data-volume]").first(),
		expand: async () => {
			await page.locator("main").press("ArrowRight");
			await expect(page).toHaveURL(new RegExp("/read/" + id + "$"));
		},
	};
}

test("offline expansion keeps the delivered answer and retry opens the same idea's source", async ({
	page,
	context,
}, info) => {
	const card = await firstCard(page);
	await context.setOffline(true);
	try {
		await card.expand();
		await expect(card.answer).toHaveText(card.reveal);
		await expect(card.answer).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Retry passage" }),
		).toBeVisible();
		await expect(page.locator("[data-paragraph]")).toHaveCount(0);
		if (process.env.RIFFLE_RECORD)
			await page.screenshot({ path: info.outputPath("offline.png") });
	} finally {
		await context.setOffline(false);
	}
	await page.getByRole("button", { name: "Retry passage" }).click();
	await expect(card.original).toHaveText(/\S/);
	await expect(card.answer).toHaveCount(0);
});

test("a slow edition cannot spoil the continuation or grant premature reading credit", async ({
	page,
}) => {
	const card = await firstCard(page);
	let release: () => void = () => {};
	const pending = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(editions, async (route) => {
		await pending;
		await route.continue();
	});
	const guestHistory = () =>
		page.evaluate(
			() =>
				new Promise<unknown>((resolve, reject) => {
					const open = indexedDB.open("riffle-guest");
					open.onerror = () => reject(open.error);
					open.onsuccess = () => {
						const db = open.result;
						const request = db
							.transaction("activity")
							.objectStore("activity")
							.get("reader:v1");
						request.onerror = () => reject(request.error);
						request.onsuccess = () => resolve(request.result?.history);
						db.close();
					};
				}),
		);
	const before = await guestHistory();
	expect(before).toBeDefined();
	const requested = page.waitForRequest(editions);
	try {
		await card.expand();
		await requested;
		await expect(card.answer).toHaveCount(0);
		await expect(page.getByText("Opening book…")).toBeVisible();
		await expect(page.locator("[data-paragraph]")).toHaveCount(0);
		expect(await guestHistory()).toEqual(before);
	} finally {
		release();
	}
	await expect(card.original).toHaveText(/\S/);
});

test("a withdrawn edition cannot expose a previously opened passage", async ({
	page,
}) => {
	const card = await firstCard(page);
	await card.expand();
	await expect(card.original).toHaveText(/\S/);
	await page.goBack();
	await expect(page.locator('[data-active="true"] h1')).toBeVisible();
	await page.route(editions, (route) =>
		route.fulfill({ status: 404, json: { error: "unavailable" } }),
	);
	const denied = page.waitForResponse(editions);
	await card.expand();
	expect((await denied).status()).toBe(404);
	await expect(
		page
			.getByText(
				/(?:passage|edition|source|selection|book) (?:is |was )?(?:unavailable|withdrawn|no longer available)/i,
			)
			.first(),
	).toBeVisible();
	await expect(page.locator("[data-paragraph]")).toHaveCount(0);
	await expect(
		page.getByRole("link", { name: "Read the passage" }),
	).toHaveCount(0);
	await expect(card.answer).toHaveCount(0);
	await page.goBack();
	await expect(
		page.getByRole("button", { name: "Refresh catalog" }),
	).toBeVisible();
	await expect(page.locator('[data-active="true"]')).toHaveCount(0);
	await page.evaluate(() => {
		history.pushState(null, "", "/stats");
		window.dispatchEvent(new Event("riffle-navigation"));
	});
	await expect(page.getByRole("heading", { name: "Reading DNA" })).toBeVisible({
		timeout: 3000,
	});
	await page.goBack();
	await page.unroute(editions);
	await page.getByRole("button", { name: "Refresh catalog" }).click();
	await expect(page.locator('[data-active="true"] h1')).toBeVisible();
});

test("Book Mode also keeps an answer offline without serving the last authorized original", async ({
	page,
	context,
}) => {
	await firstCard(page);
	await page.locator('[data-active="true"] a[href^="/book/"]:visible').click();
	await page.locator(".chapters a").nth(20).click();
	await expect(page.locator(".mode-bar")).toBeVisible();
	const read = page.locator('[data-active="true"] a[href^="/read/"]');
	await context.setOffline(true);
	try {
		await read.click();
		await expect(page.locator(".prepared-answer")).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Retry passage" }),
		).toBeVisible();
		await expect(page.locator("[data-paragraph]")).toHaveCount(0);
	} finally {
		await context.setOffline(false);
	}
});
