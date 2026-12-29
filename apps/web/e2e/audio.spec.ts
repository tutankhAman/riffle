import { test, expect } from "@playwright/test";
test("text and sound switch independently without microphone access", async ({
	page,
}, info) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
			value: () => {
				document.documentElement.dataset.mic = "requested";
				return Promise.reject(new Error("denied"));
			},
		});
	});
	await page.goto("/");
	await page.getByLabel("Switch text language").click();
	await expect(page.getByRole("heading", { level: 1 })).toContainText("कौए");
	await page.getByRole("link", { name: "तरकीब जानें" }).click();
	await expect(
		page.getByRole("combobox", { name: "Narration language" }),
	).toHaveValue("en");
	await page.getByRole("button", { name: "Listen" }).click();
	const audio = page.locator("audio");
	await expect(audio).toHaveJSProperty("paused", false);
	await page.getByLabel("Playback speed").selectOption("1.5");
	await expect(audio).toHaveJSProperty("playbackRate", 1.5);
	await page.getByRole("button", { name: "Pause" }).click();
	await page.getByLabel("Seek narration").press("ArrowRight");
	await expect
		.poll(() =>
			audio.evaluate((el) =>
				el instanceof HTMLAudioElement ? el.currentTime : 0,
			),
		)
		.toBeGreaterThan(0);
	await page.getByRole("button", { name: "Listen" }).click();
	await page
		.getByRole("combobox", { name: "Narration language" })
		.selectOption("hi");
	await expect(audio).toHaveJSProperty("paused", true);
	await expect(audio).toHaveAttribute("src", "/audio/crow-hi-read.mp3");
	await page.getByRole("button", { name: "Listen" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
	await page.getByRole("button", { name: "English" }).click();
	await expect(audio).toHaveJSProperty("paused", false);
	await expect(page.getByText(/He dropped/)).toBeVisible();
	await expect(page.locator("html")).not.toHaveAttribute(
		"data-mic",
		"requested",
	);
	await page.screenshot({
		path: info.outputPath("narration.png"),
		fullPage: true,
	});
});
test("failed clip keeps text available and can retry", async ({ page }) => {
	await page.route("**/crow.wav", (r) => r.abort());
	await page.goto("/");
	await page.getByRole("button", { name: "Listen" }).click();
	await expect(page.getByText("Retry audio")).toBeVisible();
	await expect(page.getByRole("heading", { level: 1 })).toContainText(
		"thirsty",
	);
	await page.unroute("**/crow.wav");
	await page.getByText("Retry audio").click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
});
test("translated source remains anchored", async ({ page }) => {
	await page.goto("/source/mirror/3");
	await expect(page.getByText("¶ 3")).toBeVisible();
	await page.getByText("Options").click();
	await page.getByText("हिन्दी").click();
	await expect(page.locator("#mirror-3")).toHaveAttribute("lang", "hi");
	await expect
		.poll(() =>
			page
				.locator("#mirror-3")
				.evaluate((el) =>
					Math.abs(el.getBoundingClientRect().top - innerHeight * 0.23),
				),
		)
		.toBeLessThan(3);
});
test("one retry restarts a clip that failed while playing", async ({
	page,
}) => {
	await page.goto("/");
	await page.getByRole("button", { name: "Listen" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
	await page.locator("audio").dispatchEvent("error", { bubbles: false });
	await page.getByRole("button", { name: "Retry audio" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
});
test("font reflow keeps the same paragraph across bilingual reloads", async ({
	page,
}) => {
	for (let pass = 0; pass < 4; pass++) {
		await page.goto("/source/mirror/3?visit=" + pass);
		await page.getByText("Options").click();
		await page
			.locator("details")
			.getByRole("button", { name: pass % 2 ? "English" : "हिन्दी" })
			.click();
		await page.evaluate(() => document.fonts.ready);
		await expect(page.getByText("¶ 3")).toBeVisible();
		await expect
			.poll(() =>
				page
					.locator("#mirror-3")
					.evaluate((el) =>
						Math.abs(el.getBoundingClientRect().top - innerHeight * 0.23),
					),
			)
			.toBeLessThan(3);
	}
});
