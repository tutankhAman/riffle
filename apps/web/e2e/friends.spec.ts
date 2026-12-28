import { expect, test, type Page } from "@playwright/test";

const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) =>
	main(page).getByRole("link", { name, exact: true });

test("Friends opens from the reader shell and a check-in updates the whole journal", async ({
	page,
}) => {
	await page.goto("/library");
	if ((page.viewportSize()?.width ?? 960) < 960)
		await page.getByRole("link", { name: "Profile", exact: true }).click();
	await page.getByRole("link", { name: "Friends", exact: true }).click();
	await expect(page).toHaveURL("/friends");
	await expect(page.getByRole("img", { name: "4 of 5 days" })).toBeVisible();
	await button(page, "Log reading").click();
	const modal = page.getByRole("dialog");
	await modal.getByRole("spinbutton").fill("15");
	await button(page, "Save reading").click();
	await expect(modal).toContainText("You and Mira reached your shared goal");
	await link(page, "See reading stamps").click();
	await expect(main(page)).toContainText("4 of 6 collected");
	await expect(page.getByRole("button", { name: /On target/ })).toContainText(
		"Collected",
	);
	await link(page, "Leaderboard").click();
	const you = main(page).locator('.rank-line[data-me="true"]');
	await expect(you.locator(".rank-number")).toHaveText("2");
	await expect(you.locator("strong")).toHaveText("5");
	await button(page, "Last week").click();
	await expect(you.locator("strong")).toHaveText("4");
	await page.reload();
	await expect(you.locator("strong")).toHaveText("5");
	await link(page, "Overview").click();
	await button(page, "15 min today").click();
	await button(page, "Remove today’s entry").click();
	await expect(button(page, "Log reading")).toBeVisible();
	await page.goto("/stats");
	await expect(page.locator(".totals dd").first()).toHaveText("0 min");
});

test("a profile compares reading days and cheers persist until reset", async ({
	page,
}) => {
	await page.goto("/friends");
	await link(page, "Mira Shah is reading Persuasion").click();
	await expect(page).toHaveURL("/friends/reader/mira");
	await expect(main(page)).toContainText("The midnight reader");
	await button(page, "Together").click();
	await expect(main(page)).toContainText("Only Mira read");
	const cheer = button(page, "Cheer for Mira Shah");
	await cheer.click();
	await page.reload();
	await expect(cheer).toHaveAttribute("aria-pressed", "true");
	await button(page, "Reset demo").click();
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "Reset demo" })
		.click();
	await expect(page).toHaveURL("/friends");
	await link(page, "Mira Shah is reading Persuasion").click();
	await expect(cheer).toHaveAttribute("aria-pressed", "false");
});

test("only accepted friends see a profile and blocking closes an open profile in another tab", async ({
	page,
	context,
}) => {
	const other = await context.newPage();
	await other.goto("/friends/reader/arjun");
	await expect(
		other.getByRole("heading", { name: "Reader unavailable" }),
	).toBeVisible();
	await page.goto("/friends/people");
	await button(page, "Accept Arjun Mehta").click();
	await expect(
		other.getByRole("heading", { name: "Arjun Mehta" }),
	).toBeVisible();
	await button(page, "Manage Arjun Mehta").click();
	await button(page, "Block reader").click();
	await button(page, "Block reader").click();
	await expect(
		other.getByRole("heading", { name: "Reader unavailable" }),
	).toBeVisible();
	await expect(button(page, "Unblock Arjun Mehta")).toBeVisible();
	await other.close();
});

test("find a reader, cancel a request and preview sharing choices", async ({
	page,
}) => {
	await page.goto("/friends/people");
	const search = page.getByRole("searchbox", { name: "Find readers" });
	await search.fill("@MayaStone");
	await button(page, "Add Maya Stone").click();
	await button(page, "Cancel request to Maya Stone").click();
	await expect(button(page, "Add Maya Stone")).toBeVisible();
	await button(page, "Clear search").click();
	await link(page, "Preview my profile").click();
	await expect(main(page)).not.toContainText("The Secret Garden");
	await expect(main(page)).not.toContainText("Time this week");
	await link(page, "Manage sharing").click();
	await page.getByRole("switch", { name: "Share book titles" }).click();
	await page.getByRole("switch", { name: "Join the leaderboard" }).click();
	await link(page, "Preview my profile").click();
	await expect(main(page)).toContainText("The Secret Garden");
	await page.goto("/friends/leaderboard");
	await expect(main(page)).toContainText("hidden from the leaderboard");
	await expect(main(page).locator('.rank-line[data-me="true"]')).toHaveCount(0);
});

test("the invitation works from a deep link and repeated visits do not create extra referrals", async ({
	page,
}) => {
	await page.goto("/friends/invite");
	const dialog = page.getByRole("dialog", { name: "Invite a friend" });
	await expect(dialog.getByLabel("Invitation link")).toHaveValue(
		new URL("/friends/join/sam", page.url()).href,
	);
	await page.keyboard.press("Escape");
	await expect(page).toHaveURL("/friends");
	await link(page, "Invite").click();
	await link(page, "Preview").click();
	await button(page, "Accept invitation").click();
	await link(page, "View Sam Lee’s profile").click();
	await expect(page.getByRole("heading", { name: "Sam Lee" })).toBeVisible();
	await page.goto("/friends/join/sam");
	await expect(main(page)).toContainText("Invitation accepted");
	await expect(button(page, "Accept invitation")).toHaveCount(0);
	await page.goto("/friends/invite");
	await expect(dialog).toContainText("Sam Lee joined through your link.");
});

test("a shared goal can be created, edited, nudged once and ended", async ({
	page,
}) => {
	await page.goto("/friends");
	await button(page, "Next shared goal").click();
	await main(page)
		.getByRole("link", { name: /You & Noah/ })
		.click();
	await expect(page).toHaveURL("/friends/streak/noah");
	await button(page, "Send reminder").click();
	await page.reload();
	await expect(main(page)).toContainText("Reminder sent");
	await expect(button(page, "Send reminder")).toHaveCount(0);
	await button(page, "Edit goal").click();
	await page.getByRole("radio", { name: "4 days" }).check();
	await button(page, "Save goal").click();
	await expect(main(page)).toContainText("You reached your goal this week!");
	await button(page, "Edit goal").click();
	await button(page, "End goal").click();
	await button(page, "End goal").click();
	await button(page, "Set a goal").click();
	await page.getByRole("radio", { name: "5 days" }).check();
	await button(page, "Save goal").click();
	await expect(main(page)).toContainText("One more day together.");
});

test("the longest streak stays clear of Monday on tablets and compact desktops", async ({
	page,
}) => {
	await page.goto("/friends");
	const row = main(page).locator(".habit-line").filter({ hasText: "Mira" });
	await expect(row).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	for (const width of [320, 390, 541, 892, 1217]) {
		await page.setViewportSize({ width, height: 830 });
		const [label, day] = await Promise.all([
			row.locator("small").boundingBox(),
			row.locator(".habit-check").first().boundingBox(),
		]);
		if (!label || !day) throw Error("Missing activity row");
		expect(label.x + label.width).toBeLessThan(day.x);
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBe(width);
	}
});

test("Back restores the journal, including the exact link to a reader", async ({
	page,
}) => {
	await page.goto("/friends");
	const book = link(page, "Mira Shah is reading Persuasion");
	await book.click();
	await page.goBack();
	await expect(book).toBeFocused();
	await button(page, "Next shared goal").click();
	const goal = main(page).getByRole("link", { name: /You & Noah/ });
	await goal.click();
	await page.goBack();
	await expect(goal).toBeFocused();
	await button(page, "Show all 9 friends").click();
	const last = main(page).locator("a.habit-line").last();
	const id = await last.getAttribute("href");
	await last.click();
	await page.goBack();
	await expect(last).toHaveAttribute("href", id ?? "");
	await expect(last).toBeFocused();
	await link(page, "Leaderboard").click();
	await button(page, "Last week").click();
	const row = main(page).locator("a.rank-line").first();
	await row.click();
	await page.goBack();
	await expect(button(page, "Last week")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(row).toBeFocused();
});

test("People search survives Back, and the bell reveals filtered requests", async ({
	page,
}) => {
	await page.goto("/friends/people");
	const search = page.getByRole("searchbox", { name: "Find readers" });
	await search.fill("Mira");
	await main(page).locator('a[href="/friends/reader/mira"]').click();
	await page.goBack();
	await expect(search).toHaveValue("Mira");
	await button(page, "2 friend requests").click();
	await expect(search).toHaveValue("");
	await expect(button(page, "Accept Arjun Mehta")).toBeInViewport();
	await link(page, "Overview").click();
	await button(page, "Reset demo").click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.goBack();
	await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the reading confirmation respects ranking privacy and keeps keyboard focus", async ({
	page,
}) => {
	await page.goto("/friends/people");
	await page.getByRole("switch", { name: "Join the leaderboard" }).click();
	await link(page, "Overview").click();
	await button(page, "Log reading").click();
	await button(page, "Save reading").click();
	const modal = page.getByRole("dialog");
	await expect(modal).toContainText("reached your shared goal");
	await expect(modal).not.toContainText("rank");
	await expect(link(page, "See reading stamps")).toBeFocused();
});

test("an invitation cannot bypass a block, and unblocking does not restore the friendship", async ({
	page,
}) => {
	await page.goto("/friends/join/sam");
	await button(page, "Accept invitation").click();
	await page.goto("/friends/people");
	await button(page, "Manage Sam Lee").click();
	await button(page, "Block reader").click();
	await button(page, "Block reader").click();
	await page.goto("/friends/invite");
	await link(page, "Manage blocked readers").click();
	await expect(button(page, "Unblock Sam Lee")).toBeInViewport();
	await page.goto("/friends/join/sam");
	await expect(main(page)).toContainText("Invitation unavailable");
	await expect(button(page, "Accept invitation")).toHaveCount(0);
	await link(page, "Manage blocked readers").click();
	await button(page, "Unblock Sam Lee").click();
	await page.goto("/friends/reader/sam");
	await expect(main(page)).toContainText("Reader unavailable");
	await page.goto("/friends/achievements");
	await expect(
		page.getByRole("button", { name: /Open invitation/ }),
	).toContainText("Collected");
});

test("an exceeded goal announces the same completed target as its progress ring", async ({
	page,
}) => {
	await page.goto("/friends/streak/mira");
	await button(page, "Edit goal").click();
	await page.getByRole("radio", { name: "1 day", exact: true }).check();
	await button(page, "Save goal").click();
	const ring = main(page).getByRole("img", { name: "1 of 1 day", exact: true });
	await expect(ring).toHaveText("1/1");
	await expect(main(page)).toContainText("You reached your goal this week!");
});

test("an unavailable sample store leaves the journal usable without writing to the service", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const original = Storage.prototype.setItem;
		Storage.prototype.setItem = function (key, value) {
			if (key.startsWith("riffle:friends:"))
				throw new DOMException("Storage full", "QuotaExceededError");
			original.call(this, key, value);
		};
	});
	await page.goto("/friends");
	const writes: string[] = [];
	page.on("request", (request) => {
		if (!["HEAD", "GET"].includes(request.method())) writes.push(request.url());
	});
	await button(page, "Log reading").click();
	await button(page, "Save reading").click();
	await button(page, "Done").click();
	await expect(main(page).getByRole("alert")).toContainText(
		"Changes may only last until you refresh",
	);
	await link(page, "Leaderboard").click();
	await expect(
		main(page).locator('.rank-line[data-me="true"] strong'),
	).toHaveText("5");
	await link(page, "People").click();
	await button(page, "Accept Arjun Mehta").click();
	await expect(button(page, "Manage Arjun Mehta")).toBeVisible();
	await link(page, "Invite").click();
	await link(page, "Preview").click();
	await button(page, "Accept invitation").click();
	await expect(main(page)).toContainText("Invitation accepted");
	expect(writes).toEqual([]);
});
