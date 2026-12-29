import { empty } from "@riffle/core/library";
import { nextStory, preferences } from "./navigation";
import { expect, test, type Page } from "@playwright/test";

test("onboarding tunes discovery without liking samples", async ({
	page,
}, info) => {
	await page.goto("/");
	await preferences(page);
	await page.getByText("Edit interests").click();
	await page.getByText("Psychology").click();
	await page.getByText("Money and business").click();
	await page.getByRole("button", { name: "Hindi", exact: true }).click();
	await page.getByText("Show samples").click();
	await page.getByRole("button", { name: "Pass", exact: true }).click();
	await page.getByRole("button", { name: "Pass", exact: true }).click();
	await page.getByText("More like this").click();
	await page.screenshot({
		path: info.outputPath("interests.png"),
		fullPage: info.project.name === "desktop",
	});
	await page.getByText("Show my feed").click();
	await expect(page.getByRole("link", { name: "बही खोलें" })).toBeVisible();
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await page.getByText("Liked", { exact: true }).click();
	await expect(page.getByText(/No books here/)).toBeVisible();
	await preferences(page);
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
	await preferences(page);
	await page.getByText("Edit interests").click();
	await page.getByText("Skip", { exact: true }).click();
	await nextStory(page);
	await page.getByLabel("Save idea").click();
	await page.getByLabel("Like idea").click();
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await page.reload();
	await expect(page.locator(".cover-grid button")).toHaveCount(2);
	await expect(page.getByText("The Lightkeeper’s Ledger")).toHaveCount(0);
	await page.screenshot({
		path: info.outputPath("library.png"),
		fullPage: info.project.name === "desktop",
	});
	const grid = page.locator(".cover-grid");
	await grid.getByText(/Field Guide/).click();
	await page.locator(".book-record summary").click();
	await page.getByText("Remove history").click();
	await page.getByText("Confirm removal").click();
	await expect(
		page.getByRole("group", { name: "Confirm deletion" }),
	).toHaveCount(0);
	await expect(page.getByText("Remove history")).toHaveCount(0);
	await page.getByText("Liked", { exact: true }).click();
	await expect(grid.getByText(/Field Guide/)).toBeVisible();
	await page.getByText("Saved", { exact: true }).click();
	await expect(grid.getByText(/Field Guide/)).toBeVisible();
	await expect(page.getByText("Unsave")).toBeVisible();
	await page.getByText("Profile").click();
	await page.getByText("Clear all history").click();
	await page.getByText("Confirm removal").click();
	await expect(
		page.getByRole("group", { name: "Confirm deletion" }),
	).toHaveCount(0);
	await page.reload();
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await page.getByText("Reading", { exact: true }).click();
	await expect(page.locator(".cover-grid button")).toHaveCount(0);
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
		page.getByRole("heading", { name: "Let’s get you started" }),
	).toBeVisible();
	await page.getByText("Fiction", { exact: true }).click();
	await page.getByText("Continue", { exact: true }).click();
	await expect(page).toHaveURL(/\/discover/);
	await page.locator(".welcome-quote").waitFor({ state: "detached" });
	await page.getByRole("link", { name: "Profile", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "Local test account" }),
	).toBeVisible();
	await page.getByRole("link", { name: "Library", exact: true }).click();
	// Discover records the first visit. Only the guest's saved ideas must be absent.
	await page.getByRole("button", { name: "Saved", exact: true }).click();
	await expect(page.getByText(/No books here/)).toBeVisible();
	await page.getByText("Profile").click();
	await page.getByText("Sign out of test account").click();
	await page.getByText("Preview a test account").click();
	await page.getByText(/Keep guest choices/).click();
	await page.getByText("Skip", { exact: true }).click();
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
function guestRecord(page: Page, key: string) {
	return page.evaluate(async (name) => {
		const connection = await new Promise<IDBDatabase>((resolve, reject) => {
			const open = indexedDB.open("riffle-guest");
			open.onsuccess = () => resolve(open.result);
			open.onerror = () => reject(open.error);
		});
		try {
			return await new Promise<unknown>((resolve, reject) => {
				const read = connection
					.transaction("activity")
					.objectStore("activity")
					.get(name);
				read.onsuccess = () => resolve(read.result);
				read.onerror = () => reject(read.error);
			});
		} finally {
			connection.close();
		}
	}, key);
}
test("active original reading creates a current read and genre breakdown", async ({
	page,
}, info) => {
	await page.goto("/source/bell/2");
	await expect(page.getByText("¶ 2")).toBeVisible();
	await expect
		.poll(() => guestRecord(page, "reader:v1"), { timeout: 8000 })
		.toMatchObject({
			history: { ledger: { seen: expect.arrayContaining(["bell:2"]) } },
		});
	await page.goto("/stats");
	await expect(page.getByText("Mystery and thriller")).toBeVisible();
	await page.screenshot({
		path: info.outputPath("profile.png"),
		fullPage: info.project.name === "desktop",
	});
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await page.getByText("Reading", { exact: true }).click();
	await expect(
		page.locator(".cover-grid").getByText(/The Lightkeeper/),
	).toBeVisible();
	await expect(page.getByText(/0 \/ 3 ideas/)).toBeVisible();
});

test("a stale guest tab cannot restore history after deletion", async ({
	page,
}) => {
	await page.goto("/discover/bell");
	await page.getByLabel("Save idea").click();
	// Verify the save has committed before hard navigation tears down IndexedDB.
	await expect
		.poll(() => guestRecord(page, "reader:v1"))
		.toMatchObject({ saved: ["bell"] });
	await page.goto("/profile");
	await page.reload();
	await expect(page.locator(".stats").getByText("Discovered")).toContainText(
		"1",
	);
	const other = await page.context().newPage();
	// Simulate a frozen tab that missed the invalidation notification.
	await other.addInitScript(() => {
		window.BroadcastChannel = class extends BroadcastChannel {
			constructor(name: string) {
				super("isolated-" + name);
			}
		};
	});
	await other.goto("/preferences");
	const large = other.getByRole("button", { name: "Large text", exact: true });
	await expect(large).toBeVisible();
	const audioKeys = [
		"audio:v1:ledger:voice:neha",
		"audio:v1:ledger:translated:hi:voice:neha",
	];
	await page.evaluate(async (keys) => {
		const request = indexedDB.open("riffle-guest");
		await new Promise<void>((resolve, reject) => {
			request.onerror = () => reject(request.error);
			request.onsuccess = () => {
				const tx = request.result.transaction("activity", "readwrite");
				for (const key of keys)
					tx.objectStore("activity").put({ seconds: 12 }, key);
				tx.oncomplete = () => {
					request.result.close();
					resolve();
				};
				tx.onabort = () => reject(tx.error);
			};
		});
	}, audioKeys);
	await page.getByText("Clear all history").click();
	await page.getByText("Confirm removal").click();
	await expect(page.locator(".stats").getByText("Discovered")).toContainText(
		"0",
	);
	for (const key of audioKeys)
		expect(await guestRecord(page, key)).toBeUndefined();
	await large.click();
	await expect(other).toHaveURL(/\/profile$/);
	await expect(other.locator(".stats").getByText("Discovered")).toContainText(
		"0",
		{ timeout: 3000 },
	);
	await page.reload();
	await expect(page.locator(".stats").getByText("Discovered")).toContainText(
		"0",
	);
	await expect(page.locator(".stats").getByText("Saved ideas")).toContainText(
		"1",
	);
	await other.close();
});

test("a guest merge clears the other tab's active reader and resume point", async ({
	page,
}) => {
	await page.goto("/source/bell/2");
	await expect(page.getByText("¶ 2")).toBeVisible();
	await expect
		.poll(() => guestRecord(page, "position:v1:ledger"))
		.toMatchObject({ id: "bell", paragraph: 2 });
	const other = await page.context().newPage();
	await other.goto("/profile");
	await expect(other.locator(".stats").getByText("Discovered")).toContainText(
		"1",
	);
	await other.getByText("Preview a test account").click();
	await other.getByText(/Keep guest choices/).click();
	await other.getByText("Skip", { exact: true }).click();
	await expect(
		other.getByRole("heading", { name: "Local test account" }),
	).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Guest reader" }),
	).toBeVisible();
	await expect(page.locator(".stats").getByText("Discovered")).toContainText(
		"0",
	);
	expect(await guestRecord(page, "position:v1:ledger")).toBeUndefined();
	await other.close();
});

test("shelf previews, selection, and collection controls work together", async ({
	page,
}, info) => {
	await page.goto("/library");
	await expect(page.getByText("No books here yet")).toBeVisible();
	await page.evaluate(async (data) => {
		const connection = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open("riffle-guest");
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const tx = connection.transaction("activity", "readwrite");
		const store = tx.objectStore("activity");
		const history = Object.fromEntries(
			["crow", "tide", "station", "power", "ledger"].map((id, i) => {
				const last = ["crow", "tide", "station", "capone", "bell"][i];
				return [
					id,
					{
						last,
						at: 200 - i,
						readAt: 100 + i,
						skips: 0,
						seen: [last + ":1"],
						finished: { [last!]: 1 },
						days: {},
						completed: i === 4 ? 104 : null,
					},
				];
			}),
		);
		store.put(
			{ ...data, history, likes: ["tide"], saved: ["bell"] },
			"reader:v1",
		);
		await new Promise<void>((resolve, reject) => {
			tx.oncomplete = () => resolve();
			tx.onabort = () => reject(tx.error);
		});
		connection.close();
	}, empty());
	await page.goto("/stats");
	await page.reload();
	const covers = page.locator(".return-books a");
	await expect(covers).toHaveCount(4);
	await expect(covers.first().locator(".jacket")).toBeVisible();
	await expect(covers.first()).toHaveAccessibleName(
		/Resume reading .+, \d+% complete/,
	);
	const [first, second] = await covers.evaluateAll((links) =>
		links.map((link) => link.getBoundingClientRect().top),
	);
	expect(first).toEqual(second);
	await page.goto("/library");
	const spines = page.locator(".volumes button");
	const grid = page.locator(".cover-grid button");
	const title = page.locator(".desk-title h3");
	await expect(spines).toHaveCount(5);
	const open = page.locator('.volumes [data-open="true"]');
	await expect(open).toHaveCount(1);
	await expect(spines.last()).toHaveAttribute("data-open", "true");
	await expect(spines.last()).toHaveAccessibleName(/Lightkeeper/);
	await expect(spines.last().locator(".jacket")).toBeVisible();
	await expect(title).toContainText("Lightkeeper");
	if (info.project.name === "desktop") {
		await page.setViewportSize({ width: 1920, height: 1080 });
		const panel = page.locator(".folio");
		const side = await page.locator(".sidebar").boundingBox();
		if (!side) throw Error("Missing sidebar");
		const bounds = await panel.boundingBox();
		if (!bounds) throw Error("Missing library");
		expect(bounds.x - side.x - side.width).toBeLessThan(25);
		expect(1920 - bounds.x - bounds.width).toBeLessThan(25);
		await spines.first().hover();
		await expect(spines.first().locator(".jacket")).toBeVisible();
		await expect(spines.last().locator(".jacket")).toBeHidden();
		await expect(open).toHaveCount(1);
		await title.hover();
		await expect(spines.first().locator(".jacket")).toBeHidden();
		await expect(spines.last().locator(".jacket")).toBeVisible();
		await expect(title).toContainText("Lightkeeper");
		await spines.first().click();
	} else {
		await page.getByRole("button", { name: "Scroll shelf left" }).tap();
		await spines.first().tap();
	}
	await expect(title).toContainText("Crow");
	await spines.first().press("ArrowRight");
	await expect(spines.nth(1)).toBeFocused();
	await spines.nth(1).press("Enter");
	await expect(title).toContainText("Field Guide");
	await page.getByRole("button", { name: "Finished", exact: true }).click();
	await expect(grid).toHaveCount(1);
	await expect(grid).toContainText("Lightkeeper");
	await page.getByRole("button", { name: "All", exact: true }).click();
	await page
		.getByRole("combobox", { name: "Sort collection" })
		.selectOption("Title");
	await expect(grid.first()).toContainText("Field Guide");
	await page
		.getByRole("searchbox", { name: "Search by title or author" })
		.fill("aesop");
	await expect(grid).toHaveCount(1);
	await grid.click();
	await expect(title).toContainText("Crow");
	await page.setViewportSize({ width: 320, height: 600 });
	await expect(spines.first()).toBeInViewport();
	expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
	if (info.project.name === "desktop") {
		const rail = page.locator(".volumes");
		await expect.poll(() => rail.evaluate((n) => n.scrollLeft)).toBe(0);
		const box = await rail.boundingBox();
		if (!box) throw Error("Missing shelf");
		await page.mouse.move(box.x + 200, box.y + 100);
		await page.mouse.down();
		await page.mouse.move(box.x + 50, box.y + 100, { steps: 10 });
		await page.mouse.up();
		const range = await rail.evaluate((n) => n.scrollWidth - n.clientWidth);
		expect(range).toBeGreaterThan(0);
		await expect
			.poll(() => rail.evaluate((n) => n.scrollLeft))
			.toBe(Math.min(150, range));
		await expect(title).toContainText("Crow");
	}
});
