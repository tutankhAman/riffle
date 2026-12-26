import { expect, test } from "@playwright/test";

test("live reading preferences, layout and saved styles survive reopening", async ({
	page,
}, info) => {
	await page.goto("/#/read/jane-eyre-v1-1");
	const article = page.locator(".volume-text");
	const open = page.getByRole("button", { name: "Reading preferences" });
	const panel = page.getByRole("dialog", { name: "Reading preferences" });
	const choose = (name: string) =>
		panel.getByRole("button", { name, exact: true }).click();
	const initialMode = info.project.name === "phone" ? "scroll" : "page";
	await expect(article).toHaveAttribute("data-mode", initialMode);
	await open.click();
	await choose("Midnight");
	await expect(article).toHaveCSS("color", "rgb(226, 222, 211)");
	await choose("Linen");
	await expect
		.poll(() =>
			page
				.locator(".volume")
				.evaluate((el) => getComputedStyle(el, "::before").backgroundImage),
		)
		.toContain("repeating-linear-gradient");
	await choose("Font");
	await panel.getByLabel("Font family").selectOption("Inter");
	await panel.getByLabel("Font size").press("Home");
	await expect(article).toHaveCSS("font-size", "14px");
	await expect(article).toHaveCSS("font-family", /Inter Variable/);
	await choose("Layout");
	await choose("Pages");
	await expect(panel.getByText("Double", { exact: true })).toHaveCount(0);
	await expect(article).toHaveCSS("column-count", "1");
	await panel.getByLabel("Line spacing").press("End");
	await panel.getByLabel("First-line indent").press("End");
	await expect(article.locator("p + p").first()).toHaveCSS(
		"text-indent",
		"42px",
	);
	await expect(article).toHaveCSS("line-height", "33.6px");
	await choose("Save style");
	await panel.getByLabel("Style name").fill("After dark");
	await choose("Save");
	await choose("Reset");
	await expect(article).toHaveAttribute("data-mode", initialMode);
	await page.reload();
	await open.click();
	await choose("More");
	await choose("After dark");
	await page.keyboard.press("Escape");
	await expect(panel).toBeHidden();
	await expect(article).toHaveCSS("font-size", "14px");
	await page.reload();
	await expect(article).toHaveAttribute("data-mode", "page");
	await expect(article).toHaveCSS("font-size", "14px");
	await expect(article).toHaveCSS("color", "rgb(226, 222, 211)");
	await open.click();
	await choose("More");
	await choose("Rename After dark");
	await panel.getByLabel("Style name").fill("Late");
	await choose("Save");
	await choose("Delete Late");
	await expect(panel.getByRole("button", { name: "Late" })).toHaveCount(0);
});
