import { expect, test } from "@playwright/test";

test("the toolbar and Aa switch the page and audiobook together", async ({
	page,
}) => {
	const gate = Promise.withResolvers<void>();
	await page.route("**/v1/audio/**/hi?part=translation**", async (route) => {
		await gate.promise;
		await route.fulfill({ json: { text: "यह हिन्दी का पाठ है। ".repeat(8) } });
	});
	await page.goto("/#/volume/meditations-v1-1/0");
	const toolbar = page.locator(".volume-bar > select");
	const first = page.locator(".volume-text p:visible").first();
	await expect(first).toBeVisible();
	await toolbar.selectOption("hi");
	try {
		await expect(
			page
				.getByRole("group", { name: "AI audiobook in Hindi" })
				.getByRole("button", { name: /Listen from here|Start listening/ }),
		).toBeVisible();
		await expect(page.getByText("Translating to Hindi…")).toBeVisible({
			timeout: 2000,
		});
	} finally {
		gate.resolve();
	}
	await expect(first).toHaveAttribute("lang", "hi");
	await expect(first).toContainText("हिन्दी");
	await page.locator(".aa-trigger").click();
	const panel = page.getByRole("dialog", { name: "Reading preferences" });
	const language = panel.getByRole("combobox", { name: "Read and listen in" });
	await expect(language).toHaveValue("hi");
	await language.selectOption("en");
	await expect(panel).toBeHidden();
	await expect(toolbar).toHaveValue("en");
	await expect(first).not.toContainText("हिन्दी");
	await expect(
		page
			.getByRole("group", { name: "AI audiobook in English" })
			.getByRole("button", { name: /Listen from here|Start listening/ }),
	).toBeVisible();
});
