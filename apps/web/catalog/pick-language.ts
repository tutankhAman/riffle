import { expect, type Page } from "@playwright/test";
import {
	narrationLanguages,
	type NarrationLocale,
} from "@riffle/core/languages";
export async function pickLanguage(
	page: Page,
	locale: string,
	compare = false,
) {
	const label = compare ? "Translate into" : "Read and listen in";
	if (
		!compare &&
		!(await page
			.locator(".volume-bar > .language-trigger, .aa-panel[open]")
			.count())
	)
		await page.locator(".aa-trigger").click();
	const scope = page.locator(
		compare
			? ".passage-panel"
			: (await page.locator(".aa-panel[open]").count())
				? ".aa-panel"
				: ".volume-bar",
	);
	await scope.getByRole("button", { name: label, exact: true }).click();
	const dialog = page.getByRole("dialog", { name: label, exact: true });
	await expect(dialog.locator("li button[aria-current]")).toHaveCount(1);
	await dialog
		.getByRole("button", {
			name: narrationLanguages[locale as NarrationLocale],
			exact: true,
		})
		.click();
	await expect(dialog).toBeHidden();
}
