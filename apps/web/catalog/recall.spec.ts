import { expect, test, type Page } from "@playwright/test";

const idea = "the-rain-inside-the-hall-v1-2";
const answer = "Father rolled dried peas across a sheet of tin.";
const paragraph = `[data-chapter="${idea}"][data-paragraph="1"]`;

async function openReview(page: Page) {
	const source = page.locator(paragraph);
	await page.clock.install();
	await page.goto("/#/read/" + idea);
	await expect(page.locator(".prepared-answer")).toHaveText(answer);

	await source.evaluate((node) => node.scrollIntoView({ block: "center" }));
	await expect(source).toBeInViewport({ ratio: 0.55 });
	await page.clock.runFor(7500);
	await page.getByRole("button", { name: "Back", exact: true }).click();
	await expect(page.locator('[data-active="true"] h1')).toBeVisible();
	const review = page.getByRole("link", { name: "Recall an idea" });
	await expect(review).toHaveCount(0);
	await page.clock.fastForward(31000);
	await review.click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"What made the sound of rain at Jubilee Hall?",
	);
	return source;
}

test("delayed recall keeps feedback after submission and reopens the credited passage", async ({
	page,
}, info) => {
	const source = await openReview(page);
	if (process.env.RIFFLE_RECORD)
		await page.screenshot({ path: info.outputPath("question.png") });
	const posts: string[] = [];
	page.on("request", (r) => {
		if (r.method() === "POST" && r.url().endsWith("/v1/recall"))
			posts.push(r.postData() ?? "");
	});
	await page.getByLabel("Your answer").fill("Some peas rolling on metal.");
	await page.getByRole("button", { name: "Submit" }).click();
	// Recording the attempt removes this idea from the due queue. Its feedback must remain mounted.
	await expect(page.getByText(answer, { exact: true })).toBeVisible();
	if (process.env.RIFFLE_RECORD)
		await page.screenshot({ path: info.outputPath("feedback.png") });
	expect(posts.map((body) => JSON.parse(body))).toEqual([
		{ idea, answer: "Some peas rolling on metal." },
	]);
	await page.getByRole("link", { name: "Revisit passage" }).click();
	await expect(page).toHaveURL(new RegExp("#/source/" + idea + "/1$"));
	await expect(source).toContainText("forty years backstage at Jubilee Hall");
	await expect(source).toBeInViewport({ ratio: 0.55 });
});

test("a direct edition link stays readable during a mixed feed outage", async ({
	page,
}) => {
	await page.route("**/v1/feed", (route) =>
		route.fulfill({ status: 503, json: { error: "feed unavailable" } }),
	);
	await page.goto("/#/read/" + idea);
	await expect(page.locator(".prepared-answer")).toHaveText(answer);
	await page.getByRole("link", { name: "Read the passage" }).click();
	await expect(page.locator(paragraph)).toBeInViewport({ ratio: 0.55 });
});

test("skipping a reflection sends nothing", async ({ page }) => {
	let requests = 0;
	await page.route("**/v1/recall", (route) => {
		requests++;
		return route.abort();
	});
	await openReview(page);
	await page.getByLabel("Your answer").fill("Unsent draft");
	await page.getByRole("button", { name: "Skip", exact: true }).click();
	await expect(page.getByRole("heading", { name: "Skipped" })).toBeVisible();
	expect(requests).toBe(0);
});
for (const outcome of ["partial", "offline"]) {
	test("reviewed answer and source survive " + outcome, async ({ page }) => {
		await page.route("**/v1/recall", (route) =>
			outcome === "offline"
				? route.abort()
				: route.fulfill({ json: { outcome } }),
		);
		await openReview(page);
		await page.getByLabel("Your answer").fill("Tin");
		await page.getByRole("button", { name: "Submit" }).click();
		await expect(
			page.getByRole("heading", {
				name: outcome === "partial" ? "Partly recalled" : "Review it yourself",
			}),
		).toBeVisible();
		await expect(page.getByText(answer, { exact: true })).toBeVisible();
		await expect(
			page.getByRole("link", { name: "Revisit passage" }),
		).toHaveAttribute("href", "#/source/" + idea + "/1");
	});
}
