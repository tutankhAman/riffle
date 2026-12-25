import { test, expect, type Page } from "@playwright/test";

async function atParagraph(page: Page, id: string) {
	await expect
		.poll(async () =>
			page
				.locator("#" + id)
				.evaluate((node) =>
					Math.abs(node.getBoundingClientRect().top - innerHeight * 0.23),
				),
		)
		.toBeLessThan(3);
}
test("continuous reading restores a source anchor after font changes, resize, Back and reload", async ({
	page,
}, info) => {
	await page.goto("/#/discover/bell");
	await page.getByRole("link", { name: "Open the ledger" }).click();
	await page.getByText("Read the passage").click();
	await expect(page).toHaveURL(/source\/bell\/2$/);
	await atParagraph(page, "bell-2");
	await page.getByRole("link", { name: "Next chapter" }).click();
	await atParagraph(page, "mirror-1");
	await page.locator("#mirror-3").evaluate((el) => el.scrollIntoView());
	await expect(page.getByText("¶ 3")).toBeVisible();
	await page.getByRole("button", { name: "Large text" }).click();
	await atParagraph(page, "mirror-3");
	await page.screenshot({ path: info.outputPath("source.png") });
	await page.setViewportSize({ width: 470, height: 710 });
	await atParagraph(page, "mirror-3");
	await page.reload();
	await atParagraph(page, "mirror-3");
	await page.getByRole("link", { name: "Chapter 2 · The mirror" }).click();
	await expect(page.getByRole("link", { name: "Resume" })).toHaveAttribute(
		"href",
		"#/source/mirror/3",
	);
	await page.goBack();
	await atParagraph(page, "mirror-3");
	await page.getByRole("link", { name: "Next chapter" }).click();
	await atParagraph(page, "window-1");
	await expect(page.getByText("End of book")).toBeVisible();
});

test("Book Mode isolates chapters and returns to the selected mixed idea", async ({
	page,
}, info) => {
	await page.goto("/#/discover/bell");
	await page.getByRole("link", { name: /The Lightkeeper/ }).click();
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({ path: info.outputPath("book.png"), fullPage: true });
	await page.getByText("Start at the beginning").click();
	await expect(page.getByText("Book Mode")).toBeVisible();
	for (const id of ["mirror", "window"]) {
		await page.getByLabel("Next story").click();
		await expect(page).toHaveURL(new RegExp("mode/" + id + "$"));
		await expect(
			page.getByRole("link", { name: /The Lightkeeper/ }),
		).toHaveCount(1);
	}
	await expect(page.getByLabel("Next story")).toBeDisabled();
	await page.reload();
	await page.getByText("Return to discovery").click();
	await expect(page).toHaveURL(/discover\/bell$/);
	await page.getByLabel("Next story").click();
	await expect(page).toHaveURL(/discover\/capone$/);
});

test("partial access, local reports and direct entry", async ({ page }) => {
	await page.goto("/#/source/tide/1");
	await expect(page.getByText("End of available excerpt")).toBeVisible();
	await page.getByText("Options").click();
	await page.getByText("Report mismatch").click();
	await page.getByLabel("Report reason").selectOption("Audio mismatch");
	await page.getByText("Save report").click();
	await expect(page.getByText(/Mismatch saved/)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page).toHaveURL(/#\/discover$/);
	await page.goto("/#/source/party/1");
	await expect(page.getByText("Page unavailable")).toBeVisible();
});
test("returning to Book Mode leaves the continuous reading anchor intact", async ({
	page,
}) => {
	await page.goto("/#/source/bell/4");
	await atParagraph(page, "bell-4");
	await page.getByText("Options").click();
	await page.locator("details").getByText("Book Mode").click();
	await page.getByLabel("Next story").click();
	await page.getByRole("link", { name: /The Lightkeeper/ }).click();
	await expect(
		page.getByRole("link", { name: "Resume", exact: true }),
	).toHaveAttribute("href", "#/source/bell/4");
	await page.getByRole("link", { name: "Resume Book Mode" }).click();
	await expect(page).toHaveURL(/mode\/mirror$/);
});

test("book detail exposes progress and shares likes with the feed", async ({
	page,
}) => {
	await page.goto("/#/discover/bell");
	await page.getByRole("link", { name: /Lightkeeper/ }).click();
	await expect(page.getByText(/0 of 3 ideas explored/)).toBeVisible();
	await page.getByRole("button", { name: "Like book" }).click();
	await page.keyboard.press("Escape");
	await expect(page.getByLabel("Like book")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
});
