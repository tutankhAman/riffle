import { readingRoomEnabled } from "../src/features";
import { expect, test } from "@playwright/test";

test(
	readingRoomEnabled
		? "compare sources without adding likes and find a title"
		: "Reading room is hidden and direct links are disabled",
	async ({ page }) => {
		await page.addInitScript(() =>
			localStorage.setItem("riffle:mute-hooks", "true"),
		);
		await page.goto("/#/library");
		await expect(
			page.getByRole("heading", { name: "Library", exact: true }),
		).toBeVisible();
		await expect(
			page.getByRole("main").getByRole("link", { name: "Reading room" }),
		).toHaveCount(0);
		const menu = page.getByRole("button", { name: "Open sidebar" });
		if (await menu.isVisible()) await menu.click();
		const room = page
			.getByRole("complementary", { name: "Sidebar" })
			.getByRole("link", { name: "Reading room" });
		if (!readingRoomEnabled) {
			await expect(
				page.getByRole("complementary", { name: "Sidebar" }),
			).toBeVisible();
			await expect(room).toHaveCount(0);
			if (await menu.isVisible())
				await page.getByRole("button", { name: "Close sidebar" }).click();
			await page.goto("/#/room");
			await expect(
				page.getByRole("heading", { name: "Page unavailable" }),
			).toBeVisible();
			await expect(page.locator(".room")).toHaveCount(0);
			return;
		}
		await room.click();
		await expect(page).toHaveURL(/#\/room$/);
		if (await menu.isVisible())
			await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
		else await expect(room).toHaveAttribute("aria-current", "page");
		await expect(page.getByText(/lines are fictional/)).toBeVisible();
		await page.getByRole("button", { name: "Restraint" }).click();
		await expect(page.getByText(/You chose Restraint/)).toBeVisible();
		const links = page.locator(".room-source");
		await expect(links).toHaveCount(6);
		for (let i = 0; i < 6; i++) {
			const link = links.nth(i);
			const href = await link.getAttribute("href");
			await link.click();
			await expect(
				page.locator(
					'[data-chapter="' + href!.split("/")[2] + '"][data-paragraph="1"]',
				),
			).toBeInViewport();
			await page.goBack();
			await expect(
				page.getByRole("heading", { name: "Reading room" }),
			).toBeVisible();
		}
		await page.getByRole("button", { name: /Browse all books/ }).click();
		const input = page.getByLabel("Title or author");
		await expect(input).toBeFocused();
		await input.fill("zzzz");
		await expect(page.getByText(/No matches/)).toBeVisible();
		await input.fill("Austen");
		await expect(page.locator(".room .book").first()).toBeVisible();
		await page.goto("/#/library");
		await page.getByRole("button", { name: "Liked", exact: true }).click();
		await expect(page.getByText(/No books here/)).toBeVisible();
		await page.goto("/#/stats");
		await page.getByRole("button", { name: "Month", exact: true }).click();
		await expect(page.getByText(/three days this month/)).toBeVisible();
	},
);

test("passage playback clears navigation and aligns with the text", async ({
	page,
}) => {
	await page.goto("/#/source/the-prince-v1-19/1");
	const player = page.locator(".book-audio");
	await expect(player).toBeVisible();
	const bounds = await player.boundingBox();
	const sheet = await page.locator(".sheet").boundingBox();
	expect(
		Math.abs(bounds!.x + bounds!.width / 2 - sheet!.x - sheet!.width / 2),
	).toBeLessThan(2);
	const pill = page.locator(".mobile-pill");
	const nav = (await pill.count()) ? await pill.boundingBox() : null;
	if (nav) expect(bounds!.y + bounds!.height).toBeLessThan(nav.y);
});
