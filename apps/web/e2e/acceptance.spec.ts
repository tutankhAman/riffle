import { nextStory, preferences } from "./navigation";
import { expect, test } from "@playwright/test";
test("all routes fit and preserve keyboard access", async ({ page }, info) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.goto("/preferences");
	await page.getByText("Large text").click();
	for (const path of [
		"library",
		"onboarding",
		"stats",
		"discover/station",
		"read/tide",
		"book/tide",
		"mode/mirror",
		"source/mirror/3",
		"profile",
		"missing",
	]) {
		await page.goto("/" + path);
		await expect(page.locator("[data-page]")).toHaveAttribute(
			"data-page",
			path.split("/")[0] ?? "",
		);
		await page.evaluate(() => document.fonts.ready);
		await expect(page.getByRole("main")).toBeFocused();
		expect
			.soft(
				await page.evaluate(
					() => document.documentElement.scrollWidth - innerWidth,
				),
				path,
			)
			.toBe(0);
		expect
			.soft(await page.getByRole("main").ariaSnapshot())
			.toContain("heading");
		if (process.env.RIFFLE_RECORD)
			await page.screenshot({
				path: info.outputPath(path.split("/")[0] + ".png"),
			});
	}
	expect(errors).toEqual([]);
});
test("reader walkthrough with delayed recall", async ({ page }, info) => {
	await page.clock.install();
	await page.addInitScript(() => {
		Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
			value: () => {
				sessionStorage.setItem("mic", "requested");
				return Promise.reject(new Error("denied"));
			},
		});
	});
	await page.goto("/");
	await preferences(page);
	await page.getByText("Edit interests").click();
	await page.getByText("Skip", { exact: true }).click();
	await nextStory(page);
	await page.getByLabel("Save idea").click();
	await page.getByRole("link", { name: "Follow the tide" }).click();
	await page.getByRole("button", { name: "Listen" }).click();
	await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
	await page.getByRole("button", { name: "Pause" }).click();
	for (const paragraph of await page.locator("[data-paragraph]").all()) {
		await paragraph.evaluate((el) => el.scrollIntoView({ block: "center" }));
		await expect(paragraph).toBeInViewport({ ratio: 0.55 });
		await page.clock.runFor(5500);
	}
	await page.getByText("Read the passage").click();
	await expect(page.getByText("¶ 1")).toBeVisible();
	await page.getByText("Options").click();
	await page.locator("details").getByText("Return to discovery").click();
	await page.getByRole("link", { name: "Library", exact: true }).click();
	await page.getByRole("link", { name: "Resume · ¶ 1", exact: true }).click();
	await expect(page).toHaveURL(/source\/tide\/1/);
	await page.getByText("Options").click();
	await page.locator("details").getByText("Return to discovery").click();
	await expect(page.getByText("Recall an idea")).toHaveCount(0);
	await page.clock.fastForward(32000);
	await nextStory(page);
	await page
		.getByLabel("Your answer")
		.fill("The sea took only the boxes marked left.");
	await page.screenshot({ path: info.outputPath("question.png") });
	await page.getByRole("button", { name: "Submit" }).click();
	await expect(page.getByText("You recalled both details")).toBeFocused();
	await page.screenshot({ path: info.outputPath("feedback.png") });
	await page.getByText("Revisit passage").click();
	await expect(page).toHaveURL(/source\/tide\/2/);
	await page.getByText("Options").click();
	await page.locator("details").getByText("Return to discovery").click();
	await expect(page).toHaveURL(/discover\/tide$/);
	if (await page.locator(".mobile-pill").isVisible())
		await page.getByRole("link", { name: "Profile", exact: true }).click();
	await page.getByRole("link", { name: "Reading stats" }).click();
	await page.reload();
	await expect(page.getByText(/1 of 1 correct/)).toBeVisible();
	expect(await page.evaluate(() => sessionStorage.getItem("mic"))).toBeNull();
});

test("keyboard follows the active idea and restores focus", async ({
	page,
}) => {
	await page.goto("/");
	const main = page.getByRole("main");
	await expect(main).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect(page.getByText(/He dropped/)).toBeVisible();
	await page.keyboard.press("Tab");
	await expect(page.getByRole("button", { name: "Back" })).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("link", { name: "Find out how" })).toBeFocused();
	const tree = await main.ariaSnapshot();
	expect(tree).toContain("Listen");
	expect(tree).toMatch(
		/Switch text language[\s\S]*thirsty[\s\S]*Find out how[\s\S]*Like book[\s\S]*Save idea/,
	);
	expect(tree).not.toContain("Follow the tide");
});
