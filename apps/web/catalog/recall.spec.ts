import { expect, test } from "@playwright/test";

const idea = "the-rain-inside-the-hall-v1-2";
const answer = "Father rolled dried peas across a sheet of tin.";
const paragraph = `[data-chapter="${idea}"][data-paragraph="1"]`;

test("delayed recall keeps feedback after submission and reopens the credited passage", async ({
	page,
}) => {
	await page.clock.install();
	await page.goto("/#/read/" + idea);
	await expect(page.locator(".prepared-answer")).toHaveText(answer);
	const source = page.locator(paragraph);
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
	await page.getByLabel("Your answer").fill("Some peas rolling on metal.");
	await page.getByRole("button", { name: "Submit" }).click();
	// Recording the attempt removes this idea from the due queue. Its feedback must remain mounted.
	await expect(page.getByText(answer, { exact: true })).toBeVisible();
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
