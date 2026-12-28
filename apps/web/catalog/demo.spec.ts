import { nextStory } from "../e2e/navigation";
import { expect, test } from "@playwright/test";

test.skip(
	process.env.RIFFLE_DEMO !== "true",
	"Opt in to recording with RIFFLE_DEMO=true",
);

test("From a ride in the rain to a remembered detail", async ({
	page,
}, info) => {
	test.skip(info.project.name !== "phone", "Record the phone journey only");
	const video = page.video();
	if (!video) throw new Error("Enable Playwright video for the demo project");

	const idea = "pride-and-prejudice-v1-5";
	const answer = "She expects rain to make Jane stay overnight at Netherfield.";
	const active = page.locator('[data-active="true"]');
	const source = page.locator(`[data-chapter="${idea}"][data-paragraph="1"]`);
	// Hold each verified frame in real time. The page clock advances only the recall delay.
	async function hold(name: string, ms: number) {
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(350);
		await page.screenshot({ path: info.outputPath(name + ".png") });
		await page.waitForTimeout(ms);
	}

	await page.clock.install();
	await page.addInitScript(() =>
		localStorage.setItem("riffle:mute-hooks", "true"),
	);
	const generation: string[] = [];
	await page.route("**/v1/audio/**", (route) => {
		if (route.request().method() !== "GET")
			generation.push(route.request().method());
		return route.fulfill({ status: 404, json: { error: "missing" } });
	});

	await page.goto("/discover/" + idea);
	await expect(active.locator("h1")).toHaveText(
		"Why did Mrs. Bennet want Jane caught in the rain?",
	);
	await hold("01-curiosity", 2700);
	await active.getByRole("button", { name: "Card settings" }).click();
	await active.getByLabel("Card language").click();
	await active
		.getByLabel("Choose language")
		.getByRole("button", { name: "हिन्दी" })
		.click();
	await page.keyboard.press("Escape");
	await expect(active.locator("h1")).toHaveText(
		"मिसेज़ बेनेट क्यों चाहती थीं कि जेन बारिश में फँस जाए?",
	);
	await hold("02-hindi", 2900);
	await active.locator(`a[href="/read/${idea}"]`).click();
	await expect(page.locator(".volume-text")).toBeVisible();
	await page.locator(".volume-name").click();
	await page.getByRole("link", { name: "Explore this idea" }).click();
	await expect(page.locator(".prepared-answer")).toContainText(
		"Mrs. Bennet wants Jane to ride because rain might prevent her from coming home after dinner.",
	);
	await hold("03-answer", 2800);
	await source.evaluate((node) =>
		node.scrollIntoView({ block: "center", behavior: "smooth" }),
	);
	await expect(source).toBeInViewport({ ratio: 0.9 });
	await hold("04-original", 5600);
	await page.getByRole("link", { name: "Read the passage" }).click();
	await expect(page).toHaveURL(new RegExp("/source/" + idea + "/1$"));
	await expect(source).toBeInViewport({ ratio: 0.55 });
	await hold("05-chapters", 2800);

	await page.getByText("Options", { exact: true }).click();
	await page
		.locator("details")
		.getByRole("link", { name: "Return to discovery" })
		.click();
	await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
	await expect(page.getByLabel("Your answer")).toHaveCount(0);
	await page.clock.fastForward(31000);
	await expect(page.locator(".slide[inert] textarea")).toHaveCount(1);
	await hold("06-due", 1500);
	await nextStory(page);
	await expect(
		active.getByRole("heading", {
			name: "Why does Mrs. Bennet send Jane on horseback?",
		}),
	).toBeVisible();
	await hold("07-question", 2000);
	const reply = page.getByLabel("Your answer");
	await reply.pressSequentially(answer, {
		delay: 58,
	});
	await hold("08-reflection", 900);
	await page.getByRole("button", { name: "Submit" }).click();
	await expect(active.getByText(answer, { exact: true })).toBeVisible();
	await hold("09-retention", 4000);
	expect(generation).toEqual([]);

	await page.close();
	await video.saveAs(info.outputPath("riffle-phone-demo.webm"));
});
