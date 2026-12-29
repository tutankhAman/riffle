import { expect, test } from "@playwright/test";

test("published search opens short and full editions through their final idea", async ({
	page,
}) => {
	const response = page.waitForResponse(
		(r) => new URL(r.url()).pathname === "/v1/directory",
	);
	await page.goto("/");
	const directory: {
		edition: { bookId: string; title: string; bookSize: number };
		items: { id: string }[];
	}[] = await (await response).json();
	const books = new Set(directory.map((b) => b.edition.bookId));
	const ideas = directory.flatMap((b) => b.items.map((i) => i.id));
	console.log(
		`Published catalog has ${books.size} books and ${ideas.length} ideas`,
	);
	expect(new Set(ideas).size).toBe(ideas.length);
	for (const book of directory)
		expect(book.items).toHaveLength(book.edition.bookSize);
	const shortest = [...directory].sort(
		(a, b) => a.items.length - b.items.length,
	)[0]!;
	expect(shortest.items.length).toBeLessThan(30);
	for (const { edition, items } of [
		shortest,
		directory.find((b) => b.items.length === 30)!,
	]) {
		await page
			.getByRole("searchbox", { name: "Search books" })
			.fill(edition.title);
		await page
			.locator(".side-book")
			.filter({ hasText: edition.title })
			.first()
			.click();
		const chapters = page.locator(".chapters a");
		await expect(chapters).toHaveCount(items.length);
		const last = items.at(-1)!.id;
		await expect(chapters.last()).toHaveAttribute("href", "/mode/" + last);
		await chapters.last().click();
		await expect(page.locator(".pager .feed-status")).toHaveText("End");
		await expect(page.getByLabel("Next story")).toBeDisabled();
		await page.keyboard.press("ArrowDown");
		await expect(
			page.locator('[data-active="true"] a[href^="/read/"]'),
		).toHaveAttribute("href", "/read/" + last);
	}
});
