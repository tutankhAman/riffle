import { pickLanguage } from "./pick-language";
import { expect, test } from "@playwright/test";

// Opt in only against a release-mode API with explicit translation and TTS budgets.
if (process.env.RIFFLE_TEST_HINDI === "true" && !process.env.CI) {
	test("live Meditations narration follows the exact cached Hindi paragraph", async ({
		page,
	}) => {
		test.setTimeout(180000);
		const clips: string[] = [];
		await page.route("**/v1/audio/**", (route) => {
			const url = new URL(route.request().url());
			if (url.pathname !== "/v1/audio/meditations-v1-1/hi")
				return route.abort();
			const query = url.searchParams;
			if (
				query.get("part") === "translation" ||
				(query.get("part") === "book" && query.get("block") === "2")
			)
				return route.continue();
			return route.abort();
		});
		page.on("response", (response) => {
			if (!response.url().includes("part=book") || !response.ok()) return;
			const h = response.headers();
			clips[Number(h["x-phrase"])] = decodeURIComponent(h["x-translation"]!);
		});
		await page.goto("/#/volume/meditations-v1-1/2");
		await pickLanguage(page, "hi");
		const paragraph = page.locator('[data-volume="2"]');
		await expect(paragraph).toHaveAttribute("lang", "hi", { timeout: 45000 });
		const text = await paragraph.innerText();
		expect(text).toMatch(/\p{Script=Devanagari}/u);
		await page
			.getByRole("button", { name: /Listen from here|Start listening/ })
			.click();
		const phrase = paragraph.locator(".spoken-phrase");
		const word = phrase.locator("mark.spoken");
		await expect(word).toBeInViewport({ timeout: 45000 });
		const first = await word.innerText();
		await expect(word).not.toHaveText(first);
		await page.getByRole("button", { name: "Pause", exact: true }).click();
		await expect(
			page.getByRole("button", { name: "Resume", exact: true }),
		).toBeVisible();
		const paused = await word.innerText();
		await page.waitForTimeout(700);
		await expect(word).toHaveText(paused);
		await page.getByLabel("Audiobook speed").selectOption("1.5");
		await page.getByRole("button", { name: "Resume", exact: true }).click();
		let offset = 0;
		for (let i = 0; offset < text.length; i++) {
			await expect.poll(() => clips[i], { timeout: 35000 }).toBeTruthy();
			const clip = clips[i]!;
			expect(text.startsWith(clip, offset)).toBe(true);
			await expect(phrase).toHaveText(clip, { timeout: 35000 });
			await expect(word).toBeInViewport();
			offset += clip.length;
			while (/\s/u.test(text.charAt(offset))) offset++;
		}
		await expect(paragraph).toHaveText(text);
		await page.getByRole("button", { name: "Stop audiobook" }).click();
		await expect(word).toHaveCount(0);
	});
}
