import { expect, test } from "@playwright/test";

test("feed keys keep working after card actions, settings and reader return", async ({
	page,
}) => {
	await page.route("**/v1/audio/**", (route) => route.abort());
	await page.goto("/");
	const active = page.locator('[data-active="true"]');
	const read = active.locator("a.primary");
	const first = await read.getAttribute("href");
	await active.getByRole("button", { name: "Mute hooks", exact: true }).click();
	await page.keyboard.press("ArrowDown");
	await expect(read).not.toHaveAttribute("href", first!);
	const second = await read.getAttribute("href");
	const settings = active.getByLabel("Card settings");
	await settings.click();
	const speed = active.getByLabel("Playback speed");
	await speed.focus();
	await page.keyboard.press("ArrowDown");
	await expect(read).toHaveAttribute("href", second!);
	await page.keyboard.press("Escape");
	await expect(settings).toBeFocused();
	await page.keyboard.press("ArrowUp");
	await expect(read).toHaveAttribute("href", first!);
	await active.getByLabel("Save idea").click();
	await page.keyboard.press("ArrowRight");
	await expect(page).toHaveURL(new RegExp(first! + "$"));
	await expect(page.locator("main article")).toBeVisible();
	await page.keyboard.press("ArrowLeft");
	await expect(read).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(read).toHaveAttribute("href", second!);
	await page.keyboard.press("PageUp");
	await expect(read).toHaveAttribute("href", first!);
	await page.keyboard.press("PageDown");
	await expect(read).toHaveAttribute("href", second!);
});

test("Left returns even while the reader is loading", async ({ page }) => {
	await page.addInitScript(() =>
		localStorage.setItem("riffle:mute-hooks", "true"),
	);
	const gate = Promise.withResolvers<void>();
	await page.route("**/v1/editions/**/text*", async (route) => {
		await gate.promise;
		await route.abort();
	});
	try {
		await page.goto("/");
		const card = page.locator('[data-active="true"] .card');
		await expect(card).toBeVisible();
		await page.keyboard.press("ArrowRight");
		await expect(page.getByText("Opening book…")).toBeVisible();
		await page.keyboard.press("ArrowLeft");
		await expect(card).toBeVisible();
	} finally {
		gate.resolve();
	}
});
