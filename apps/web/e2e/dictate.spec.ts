import { expect, test, type Page } from "@playwright/test";
import { nextStory } from "./navigation";

async function guestReview(page: Page) {
	await page.clock.install();
	await page.goto("/#/read/tide");
	await expect(page.locator("[data-paragraph]").first()).toBeVisible();
	for (const paragraph of await page.locator("[data-paragraph]").all()) {
		await paragraph.evaluate((el) => el.scrollIntoView({ block: "center" }));
		await expect(paragraph).toBeInViewport({ ratio: 0.55 });
		await page.clock.runFor(5500);
	}
	await page.getByText("Read the passage").click();
	await page.getByText("Options").click();
	await page.locator("details").getByText("Return to discovery").click();
	await expect(page.locator('[data-active="true"] h1')).toBeVisible();
	await page.clock.fastForward(32000);
	await nextStory(page);
	const dictate = page.getByRole("button", { name: "Dictate", exact: true });
	await expect(dictate).toBeInViewport({ ratio: 1 });
	return dictate;
}

test("guest dictation in the browser is opt-in and editable and ignores late results", async ({
	page,
}, info) => {
	const posts: string[] = [];
	page.on("request", (r) => {
		if (r.method() === "POST") posts.push(r.url());
	});
	await page.addInitScript(() => {
		class Speech {
			lang = "";
			interimResults = false;
			onresult?: (event: unknown) => void;
			start() {
				sessionStorage.setItem("lang", this.lang);
				const reply = this.onresult;
				if (this.interimResults) {
					setTimeout(
						() =>
							reply?.({
								results: [{ isFinal: false, 0: { transcript: "lift" } }],
							}),
						200,
					);
					setTimeout(
						() =>
							reply?.({
								results: [
									{ isFinal: true, 0: { transcript: "left" } },
									{ isFinal: false, 0: { transcript: "box" } },
								],
							}),
						600,
					);
				}
				const event = {
					results: [{ isFinal: true, 0: { transcript: "left boxes" } }],
				};
				setTimeout(() => {
					reply?.(event);
					reply?.(event);
				}, 1500);
			}
			stop() {}
			abort() {
				sessionStorage.setItem("aborted", "true");
			}
		}
		Object.defineProperties(window, {
			SpeechRecognition: { value: undefined },
			webkitSpeechRecognition: { value: Speech },
		});
	});
	const dictate = await guestReview(page);
	const field = page.getByLabel("Your answer");
	await expect(page.getByText(/speech service may process/)).toBeVisible();
	if (process.env.RIFFLE_RECORD)
		await page.screenshot({ path: info.outputPath("dictate.png") });
	expect(await page.evaluate(() => sessionStorage.getItem("lang"))).toBeNull();
	await field.fill("My answer");
	await dictate.click();
	await expect(page.getByText(/Recording…/)).toBeVisible();
	expect(await page.evaluate(() => sessionStorage.getItem("lang"))).toBe(
		"en-IN",
	);
	await page.clock.runFor(300);
	await expect(field).toHaveValue("My answer lift");
	await expect(field).not.toBeEditable();
	await page.getByRole("button", { name: "Cancel", exact: true }).click();
	await page.clock.fastForward(1800);
	await expect(field).toHaveValue("My answer");
	expect(await page.evaluate(() => sessionStorage.getItem("aborted"))).toBe(
		"true",
	);
	await dictate.click();
	await page.clock.runFor(700);
	await expect(field).toHaveValue("My answer left box");
	await expect(page.getByRole("button", { name: "Submit" })).toBeDisabled();
	await page.getByRole("button", { name: "Stop", exact: true }).click();
	await page.clock.fastForward(1800);
	await expect(field).toHaveValue("My answer left boxes");
	await expect(field).toBeEditable();
	await expect(page.getByRole("button", { name: "Submit" })).toBeEnabled();
	expect(posts).toEqual([]);
});

test("Dictate opens the keyboard when browser recognition is unavailable", async ({
	page,
}) => {
	await page.addInitScript(() => {
		Object.defineProperties(window, {
			SpeechRecognition: { value: undefined },
			webkitSpeechRecognition: { value: undefined },
		});
	});
	const dictate = await guestReview(page);
	const field = page.getByLabel("Your answer");
	await dictate.click();
	await expect(field).toBeFocused();
	await expect(page.getByText(/Tap the microphone/)).toBeVisible();
	await field.fill("Can still type");
	await expect(page.getByRole("button", { name: "Submit" })).toBeEnabled();
});

test("an interrupted recognition keeps only confirmed words", async ({
	page,
}) => {
	await page.addInitScript(() => {
		class Speech {
			onresult?: (event: object) => void;
			onerror?: (event: object) => void;
			start() {
				this.onresult?.({
					results: [
						{ isFinal: true, 0: { transcript: "left" } },
						{ isFinal: false, 0: { transcript: "bottles" } },
					],
				});
			}
			stop() {
				this.onerror?.({ error: "network" });
			}
			abort() {}
		}
		Object.defineProperty(window, "SpeechRecognition", { value: Speech });
	});
	const dictate = await guestReview(page);
	const field = page.getByLabel("Your answer");
	await field.fill("They");
	await dictate.click();
	await expect(field).toHaveValue("They left bottles");
	await page.getByRole("button", { name: "Stop", exact: true }).click();
	await expect(field).toHaveValue("They left");
	await expect(field).toBeEditable();
});
