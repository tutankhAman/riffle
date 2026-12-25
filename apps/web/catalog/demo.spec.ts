import { expect, test } from "@playwright/test";

test.skip(
	process.env.RIFFLE_DEMO !== "true",
	"Opt in to recording with RIFFLE_DEMO=true",
);

test("From a theatre's monsoon to a remembered detail", async ({
	page,
}, info) => {
	test.skip(info.project.name !== "phone", "Record the phone journey only");
	const video = page.video();
	if (!video) throw new Error("Enable Playwright video for the demo project");

	const idea = "the-rain-inside-the-hall-v1-2";
	const answer = "Father rolled dried peas across a sheet of tin.";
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
	const generation: string[] = [];
	await page.route("**/v1/audio/**", (route) => {
		if (route.request().method() !== "GET")
			generation.push(route.request().method());
		return route.fulfill({ status: 404, json: { error: "missing" } });
	});

	await page.goto("/#/discover/" + idea);
	await expect(active.locator("h1")).toHaveText(
		"How did a theatre fit forty monsoons backstage?",
	);
	await hold("01-curiosity", 2700);
	await active.getByRole("button", { name: "Switch text language" }).click();
	await expect(active.locator("h1")).toHaveText(
		"थिएटर में चालीस साल तक बारिश कैसे हुई?",
	);
	await hold("02-hindi", 2900);
	await active.locator(`a[href="#/read/${idea}"]`).click();
	await expect(page.locator(".prepared-answer")).toHaveText(answer);
	await hold("03-answer", 2800);
	await source.evaluate((node) =>
		node.scrollIntoView({ block: "center", behavior: "smooth" }),
	);
	await expect(source).toBeInViewport({ ratio: 0.9 });
	await hold("04-original", 5600);
	await page.getByRole("link", { name: "Read the passage" }).click();
	await expect(page).toHaveURL(new RegExp("#/source/" + idea + "/1$"));
	await expect(source).toBeInViewport({ ratio: 0.55 });
	await hold("05-chapters", 2800);

	await page.getByText("Options", { exact: true }).click();
	await page
		.locator("details")
		.getByRole("link", { name: "Return to discovery" })
		.click();
	await expect(active.locator("h1")).toHaveAttribute("lang", "hi");
	const review = page.getByRole("link", { name: "Recall an idea" });
	await expect(review).toHaveCount(0);
	await page.clock.fastForward(31000);
	await expect(review).toBeVisible();
	await hold("06-due", 1500);
	await review.click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"What made the sound of rain at Jubilee Hall?",
	);
	await hold("07-question", 2000);
	const reply = page.getByLabel("Your answer");
	await reply.pressSequentially("He rolled dried peas over a sheet of tin.", {
		delay: 58,
	});
	await hold("08-reflection", 900);
	await page.getByRole("button", { name: "Submit" }).click();
	await expect(
		page.getByRole("heading", { name: "Review it yourself" }),
	).toBeVisible();
	await expect(page.getByText(answer, { exact: true })).toBeVisible();
	await expect(page.locator("blockquote")).toContainText(
		"forty years backstage at Jubilee Hall",
	);
	await hold("09-retention", 4000);
	expect(generation).toEqual([]);

	await page.close();
	await video.saveAs(info.outputPath("riffle-phone-demo.webm"));
});
