import { test, expect } from "@playwright/test";
test("read uncited paragraphs, jump to a chapter and resume without generating audio", async ({
	page,
}) => {
	const id = "pride-and-prejudice-v1-1";
	const calls: string[] = [];
	await page.addInitScript(() =>
		localStorage.setItem("riffle:mute-hooks", "true"),
	);
	page.on("request", (r) => {
		if (r.url().includes("/v1/audio/") && r.method() === "POST")
			calls.push("write");
	});
	await page.goto("/#/book/" + id);
	await page.getByRole("link", { name: "Read or listen", exact: true }).click();
	await expect(page.locator("[data-volume]")).toHaveCount(24);
	await expect(page.locator('[data-volume="0"]')).toContainText(
		"universally acknowledged",
	);
	await expect(page.locator('[data-volume="3"]')).toContainText("Mr. Bennet");
	const select = page.getByLabel("Go to chapter");
	await expect(select.locator("option")).toHaveCount(61);
	await select.selectOption({ label: "Chapter 7" });
	await expect(page.locator(".volume h2").first()).toHaveText("Chapter 7");
	await page.getByRole("button", { name: "Next section" }).click();
	await expect(page.locator("[data-volume]")).toHaveCount(24);
	const paragraph = page.locator("[data-volume]").nth(3);
	await paragraph.evaluate((p) => p.scrollIntoView({ block: "center" }));
	await page.waitForTimeout(2400);
	await page.goto("/#/library");
	await page.getByRole("button", { name: "Current", exact: true }).click();
	const resume = page.getByRole("link", { name: /Resume book/ }).first();
	await expect(resume).toBeVisible();
	const start = Number((await resume.getAttribute("href"))!.split("/").at(-1));
	expect(start).toBeGreaterThan(24);
	await resume.click();
	await expect(page.locator("[data-volume]").first()).toHaveAttribute(
		"data-volume",
		String(start),
	);
	expect(calls).toHaveLength(0);
});
