import { test, expect } from "@playwright/test";
if (process.env.RIFFLE_TEST_AUDIO === "true" && !process.env.CI) {
	test("automatic local development playback uses both stored language variants", async ({
		page,
	}, info) => {
		const posts: string[] = [];
		page.on("request", (r) => {
			if (r.method() === "POST" && r.url().includes("/v1/audio/"))
				posts.push(r.url());
		});
		await page.goto("/");
		const active = page.locator('[data-active="true"]');
		await expect(active.locator("h1")).toBeVisible();
		const settings = active.getByRole("button", { name: "Card settings" });
		await settings.click();
		const listen = active.getByRole("button", { name: "Listen", exact: true });
		const pause = active.getByRole("button", { name: "Pause", exact: true });
		for (const locale of ["en", "hi"]) {
			await active.getByLabel("Card language").click();
			await active
				.getByLabel("Choose language")
				.getByRole("button", { name: locale === "en" ? "English" : "हिन्दी" })
				.click();
			await expect(pause).toBeVisible({ timeout: 65000 });
			if (process.env.RIFFLE_RECORD && locale === "en")
				await page.screenshot({ path: info.outputPath("hook-playing.png") });
			await pause.click();
			await expect(active.getByLabel("Seek narration")).toBeVisible();
			if (process.env.RIFFLE_RECORD && locale === "hi")
				await page.screenshot({ path: info.outputPath("player.png") });
			await listen.click();
			await pause.click();
		}
		expect(posts.length).toBeLessThanOrEqual(2);
		const beforeReload = posts.length;
		console.log("Automatic audio requests", beforeReload);
		await page.reload();
		await settings.click();
		await expect(pause).toBeVisible();
		expect(posts.length).toBe(beforeReload);
	});
}
