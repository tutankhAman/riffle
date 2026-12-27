import { nextStory } from "../e2e/navigation";
import { test, expect } from "@playwright/test";
test.skip(
	process.env.RIFFLE_TEST_CARD_FIXTURE !== "true",
	"Requires an isolated API with a simulated Sarvam transport.",
);
test("private discovery uses the selected cover, exact passage, saves and recall", async ({
	page,
	baseURL,
}, info) => {
	test.setTimeout(110000);
	const password = crypto.randomUUID();
	const email = crypto.randomUUID() + "@example.com";
	await page.goto("/#/imports");
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	await page.getByRole("link", { name: "Log in or sign up" }).click();
	await button("Sign up").click();
	await page.getByLabel("Name", { exact: true }).fill("Mira Patel");
	await page.getByLabel("Confirm password", { exact: true }).fill(password);
	await page.getByLabel("Email").fill(email);
	await page.getByLabel("Password", { exact: true }).fill(password);
	await button("Create account").click();
	try {
		await page.getByRole("button", { name: "Skip", exact: true }).click();
		await page.goto("/#/imports");

		const file = page.getByLabel("Choose a book");
		await file.setInputFiles("catalog/examples/The Quiet Garden.txt");
		await page.getByRole("checkbox").check();
		await button("Import book").click();
		await expect(page.locator(".book-proof .cloth-cover")).toBeVisible();
		await button("Change cover").click();
		let searches = 0;
		await page.route("https://openlibrary.org/**", async (route) => {
			searches++;
			expect(new URL(route.request().url()).searchParams.get("title")).toBe(
				"The Quiet Garden",
			);
			await route.fulfill({
				json: {
					docs:
						searches === 1
							? []
							: [{ cover_i: 123, author_name: ["Mira Patel"] }],
				},
			});
		});
		await page.route("https://covers.openlibrary.org/**", (route) =>
			route.fulfill({
				path: "src/account/covers/meditations.webp",
				contentType: "image/webp",
			}),
		);
		await button("Find on Open Library").click();
		await expect(page.getByText(/No cover found/)).toBeVisible();
		await expect(page.locator(".book-proof .cloth-cover")).toBeVisible();
		await button("Find on Open Library").click();
		await expect(page.locator(".book-proof img")).toBeVisible();
		const art = await page.locator(".book-proof img").getAttribute("src");
		await button("Continue").click();
		await page.getByRole("button", { name: /Read with Riffle/ }).click();
		await expect(
			page.getByText(/0 of 5 cards.*incomplete or invalid/),
		).toBeVisible({ timeout: 12000 });
		await expect(page.locator(".progress-seal")).toHaveCount(0);
		await page.getByRole("button", { name: /Retry cards/ }).click();
		await expect(page.getByText(/5 of 5 cards/)).toBeVisible({
			timeout: 12000,
		});
		await expect(page.locator(".progress-seal")).toBeVisible();
		await expect(page.locator(".progress-book img")).toHaveAttribute(
			"src",
			art!,
		);
		await page.screenshot({
			animations: "disabled",
			path: info.outputPath("complete.png"),
		});
		await button("Explore cards").click();
		await expect(button("My books")).toHaveAttribute("aria-pressed", "true");
		const card = page.locator(".slide[data-active=true] .private-card");
		await expect(card.locator("img")).toHaveAttribute("src", art!);
		const active = page.locator(".slide[data-active=true]");
		if (info.project.name === "desktop") {
			await expect(active.locator(".book-details")).toContainText(
				"The Quiet Garden",
			);
			await expect(active.locator(".aside-heading")).toHaveText("Next idea");
			await expect(active.locator(".upcoming-books button")).toHaveCount(1);
		}
		await expect(page.locator(".slide .card:not(.private-card)")).toHaveCount(
			0,
		);
		await expect(card.locator(".setup:lang(en)")).toHaveText(
			"The orchard fell silent beside the garden gate.",
		);
		await expect(card.locator("h1.question")).toHaveText(
			"What stopped at the garden gate?",
		);
		const bounds = await card.boundingBox();
		const poster = await card.locator(".art img").boundingBox();
		expect(poster?.width).toBeCloseTo(bounds!.width, 0);
		expect(poster?.height).toBeCloseTo(bounds!.height, 0);
		await page.screenshot({ path: info.outputPath("private-card.png") });
		await expect(
			card.getByLabel("Card language").locator("option"),
		).toHaveCount(11);
		await card.getByLabel("Card language").selectOption("hi");
		await expect(card.locator(".setup:lang(hi)")).toHaveText(
			"बगीचे के फाटक के पास सन्नाटा छा गया।",
		);
		await expect(card.getByRole("heading")).toContainText("बगीचे");
		await page.route("**/audio?part=card&number=0", (route) =>
			route.fulfill({
				json: { setup: "தோட்டம் அமைதியாக இருந்தது.", hook: "வாசலில் நின்றது எது?" },
			}),
		);
		await card.getByLabel("Card language").selectOption("ta");
		await expect(card.locator("h1:lang(ta)")).toHaveText("வாசலில் நின்றது எது?");
		await card.getByLabel("Card language").selectOption("en");
		await card.getByRole("button", { name: "Like book" }).click();
		await card.getByRole("button", { name: "Save idea" }).click();
		const readPassage = card.getByRole("link", { name: "Read passage" });
		await readPassage.click();
		await expect(page).toHaveURL(/\/source-0$/);
		await expect(page.locator(".volume-text mark.card-excerpt")).toHaveText(
			"A small bird stopped at the gate.",
		);
		await expect
			.poll(() =>
				page.evaluate(() =>
					Object.keys(localStorage).some((key) =>
						key.startsWith("riffle:private-position:"),
					),
				),
			)
			.toBe(true);
		await page
			.locator(".private-volume")
			.getByRole("button", { name: "Back", exact: true })
			.click();
		await expect(button("My books")).toHaveAttribute("aria-pressed", "true");
		await nextStory(page);
		await expect(readPassage).toHaveAttribute("href", /\/source-1$/);
		const position = () =>
			page.evaluate(
				() =>
					Object.entries(localStorage).find(([key]) =>
						key.startsWith("riffle:private-position:"),
					)?.[1],
			);
		const saved = await position();
		expect(saved).toBeTruthy();
		await readPassage.click();
		await expect(
			page.locator(".volume-text mark.card-excerpt").first(),
		).toBeVisible();
		await page.goBack();
		await expect(button("My books")).toHaveAttribute("aria-pressed", "true");
		await expect(readPassage).toHaveAttribute("href", /\/source-1$/);
		expect(await position()).toBe(saved);
		await page.goto("/#/library");
		await button("Liked").click();
		await expect(page.locator(".cover-grid button")).toHaveCount(1);
		await button("Saved").click();
		await expect(page.locator(".cover-grid button")).toHaveCount(1);
		await page.locator(".book-record summary").click();
		await page.getByText("Saved idea 1").click();
		await expect(page.locator(".volume-text mark.card-excerpt")).toContainText(
			"A small bird stopped at the gate.",
		);
		await page.goto("/#/discover");
		await button("Classics").click();
		await expect(page.locator(".private-card")).toHaveCount(0);
		await button("For you").click();
		await expect(page.locator(".private-card").first()).toBeAttached();
		await expect(active.locator(".card:not(.private-card)")).toBeVisible();
		if (info.project.name === "desktop") {
			await active
				.getByRole("button", { name: /Jump to The Quiet Garden/ })
				.click();
			await expect(card).toBeVisible();
			await readPassage.click();
			await expect(
				page.locator(".volume-text mark.card-excerpt"),
			).toBeVisible();
			await page
				.locator(".private-volume")
				.getByRole("button", { name: "Back", exact: true })
				.click();
			await expect(button("For you")).toHaveAttribute("aria-pressed", "true");
			await expect(readPassage).toHaveAttribute("href", /\/source-0$/);
			await expect(active.locator(".aside-heading")).toHaveText("Up next");
			await expect(active.locator(".upcoming-books .personal")).toHaveCount(0);
			await active.locator(".upcoming-books button").first().click();
			await expect(active.locator(".card:not(.private-card)")).toBeVisible();
		}
		await page.goto("/#/library");
		await page.getByText("Edit details & cards").click();
		await button("Change cover").click();
		await button("Use default cover").click();
		await button("Continue").click();
		await page.getByRole("button", { name: /5 more cards/ }).click();
		await expect(page.getByText(/10 of 10 cards/)).toBeVisible({
			timeout: 12000,
		});
		// Hold a shelf snapshot across polls, then skip a batch to model a fast worker.
		const shelfUrl = "**/v1/me/imports/shelf";
		let count = 5;
		let polls = 0;
		await page.route(shelfUrl, async (route) => {
			const response = await route.fetch();
			const shelf = await response.json();
			shelf.items[0].cardInfo = {
				count,
				target: 20,
				status: count === 20 ? "ready" : "working",
				cost: 0,
			};
			await route.fulfill({ json: shelf });
			polls++;
		});
		await page.reload();
		const heading = page.locator(".card-progress h1");
		await expect(heading).toHaveText("Creating cards 6–10");
		await expect.poll(() => polls).toBeGreaterThan(1);
		await expect(heading).toHaveText("Creating cards 6–10");
		await expect(page.locator(".progress-seal")).toHaveCount(0);
		await expect(
			page.getByRole("link", { name: /Start reading/ }),
		).toBeVisible();
		count = 15;
		await expect(heading).toHaveText("Creating cards 16–20");
		await expect(heading.locator("span")).toHaveAttribute(
			"data-previous",
			"Creating cards 6–10",
		);
		await page.screenshot({
			animations: "disabled",
			path: info.outputPath("creating.png"),
		});
		count = 20;
		await expect(heading).toHaveText("Your book is ready");
		await expect(page.locator(".progress-seal")).toBeVisible();
		await page.unroute(shelfUrl);
		await page.goto("/#/discover");
		await button("My books").click();
		await expect(card.locator(".cloth-cover")).toBeVisible();
		await page.screenshot({ path: info.outputPath("fallback.png") });

		// A pending recall and the first private idea both follow the first classic.
		// Advancing must not bounce between the same two slides.
		await page.clock.install();
		await page.goto("/?review=1#/idea/pride-and-prejudice-v1-1");
		await page.locator(".prepared-answer").waitFor();
		const source = page.locator(
			'[data-chapter="pride-and-prejudice-v1-1"][data-paragraph="1"]',
		);
		await source.evaluate((node) => node.scrollIntoView({ block: "center" }));
		await expect(source).toBeInViewport({ ratio: 0.55 });
		await page.clock.runFor(9500);
		await button("Back").click();
		await expect(button("For you")).toHaveAttribute("aria-pressed", "true");
		await page.clock.fastForward(31000);
		await expect(page.locator(".slide[inert] textarea")).toHaveCount(1);
		const first = await active.locator("h1").innerText();
		await nextStory(page);
		await expect(active.locator(".recall")).toBeVisible();
		await nextStory(page);
		await expect(card).toBeVisible();
		await nextStory(page);
		await expect(active.locator(".card:not(.private-card)")).toBeVisible();
		await expect(active.locator("h1")).not.toHaveText(first);
	} finally {
		const result = await page.request.post("/api/auth/delete-user", {
			headers: { origin: new URL(baseURL!).origin },
			data: { password },
		});
		expect(result.ok()).toBe(true);
	}
});
