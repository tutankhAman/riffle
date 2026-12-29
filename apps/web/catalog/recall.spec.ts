import { expect, type Page, test } from "@playwright/test";
import { nextStory } from "../e2e/navigation";
import { syntheticMic } from "./reader-session";

const idea = "pride-and-prejudice-v1-1";
const answer = "A possible husband for one of their daughters.";
const paragraph = `[data-chapter="${idea}"][data-paragraph="1"]`;

async function openReview(page: Page, tamil = false) {
	const source = page.locator(paragraph);
	await page.clock.install();
	await page.goto("/idea/" + idea);
	await expect(page.locator(".prepared-answer")).toContainText(
		"The neighboring families have decided it for him.",
	);

	await source.evaluate((node) => node.scrollIntoView({ block: "center" }));
	await expect(source).toBeInViewport({ ratio: 0.55 });
	await page.clock.runFor(9500);
	await page.getByRole("button", { name: "Back", exact: true }).click();
	await expect(page.locator('[data-active="true"] h1')).toBeVisible();
	const review = page.getByRole("link", { name: "Recall an idea" });
	await expect(review).toHaveCount(0);
	if (tamil) {
		const card = page.locator('[data-active="true"]');
		await card.getByRole("button", { name: "Card settings" }).click();
		await card.getByLabel("Card language").click();
		await card
			.getByLabel("Choose language")
			.getByRole("button", { name: "Tamil" })
			.click();
		await page.keyboard.press("Escape");
	}
	await page.clock.fastForward(31000);
	await expect(page.locator(".slide[inert] textarea")).toHaveCount(1);
	await nextStory(page);
	await expect(page).toHaveURL(/\/discover/);
	await expect(page.locator('[data-active="true"] img').first()).toBeVisible();
	if (!tamil)
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			"What do neighboring families treat the new tenant as?",
		);
	return source;
}

test("delayed recall keeps feedback after submission and reopens the credited passage", async ({
	page,
}, info) => {
	const source = await openReview(page);
	if (process.env.RIFFLE_RECORD)
		await page.screenshot({
			path: info.outputPath("question.png"),
			animations: "disabled",
		});
	const posts: string[] = [];
	page.on("request", (r) => {
		if (r.method() === "POST" && r.url().endsWith("/v1/recall"))
			posts.push(r.postData() ?? "");
	});
	await page
		.getByLabel("Your answer")
		.fill("A potential match for their daughters.");
	await page.getByRole("button", { name: "Submit" }).click();
	// Recording the attempt removes this idea from the due queue. Its feedback must remain mounted.
	await expect(page.getByText(answer, { exact: true })).toBeVisible();
	if (process.env.RIFFLE_RECORD)
		await page.screenshot({
			path: info.outputPath("feedback.png"),
			animations: "disabled",
		});
	expect(posts.map((body) => JSON.parse(body))).toEqual([
		{ idea, answer: "A potential match for their daughters." },
	]);
	await page.getByRole("link", { name: "Revisit passage" }).click();
	await expect(page).toHaveURL(new RegExp("/source/" + idea + "/1$"));
	await expect(source).toContainText(
		"the rightful property of some one or other",
	);
	await expect(source).toBeInViewport({ ratio: 0.55 });
});

test("a direct edition link stays readable during a mixed feed outage", async ({
	page,
}) => {
	await page.route("**/v1/feed", (route) =>
		route.fulfill({ status: 503, json: { error: "feed unavailable" } }),
	);
	await page.goto("/idea/" + idea);
	await expect(page.locator(".prepared-answer")).toContainText(
		"The neighboring families have decided it for him.",
	);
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
	await page.getByRole("button", { name: "Dismiss", exact: true }).click();
	await expect(page.getByRole("heading", { name: "Dismissed" })).toBeVisible();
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
		await page.getByLabel("Your answer").fill("A tenant");
		await page.getByRole("button", { name: "Submit" }).click();
		await expect(
			page.getByRole("heading", {
				name: outcome === "partial" ? "Partly recalled" : "Review it yourself",
			}),
		).toBeVisible();
		await expect(page.getByText(answer, { exact: true })).toBeVisible();
		await expect(
			page.getByRole("link", { name: "Revisit passage" }),
		).toHaveAttribute("href", "/source/" + idea + "/1");
	});
}

test("dictation is opt-in and editable, and an exact answer earns feedback", async ({
	page,
}) => {
	await syntheticMic(page);
	let uploads = 0;
	let checks = 0;
	await page.route("**/v1/recall/transcribe", (route) => {
		const request = route.request();
		expect(request.method()).toBe("POST");
		expect(request.headers()["content-type"]).toContain("audio/webm");
		expect(request.postDataBuffer()?.length).toBeGreaterThan(0);
		uploads++;
		return route.fulfill({ json: { transcript: answer.slice(0, -1) } });
	});
	page.on("request", (request) => {
		if (request.url().endsWith("/v1/recall")) checks++;
	});
	await openReview(page);
	expect(
		await page.evaluate(() => sessionStorage.getItem("started")),
	).toBeNull();
	await page.getByRole("button", { name: "Dictate" }).click();
	await expect(page.getByText(/Recording…/)).toBeVisible();
	await page.clock.fastForward(28000);
	const field = page.getByLabel("Your answer");
	await expect(field).toHaveValue(answer.slice(0, -1));
	expect(uploads).toBe(1);
	expect(checks).toBe(0);
	expect(await page.evaluate(() => sessionStorage.getItem("released"))).toBe(
		"ended",
	);
	await field.fill(answer);
	await page.getByRole("button", { name: "Submit" }).click();
	await expect(page.locator('[data-result="success"]')).toContainText(
		"The neighboring families",
	);
	await nextStory(page);
	await expect(page.locator('[data-active="true"] .copy')).toBeVisible();
	await expect(page.locator(".recall")).toHaveCount(0);
});

test("cancel discards audio and a transcription error preserves the draft", async ({
	page,
}) => {
	await syntheticMic(page);
	let uploads = 0;
	await page.route("**/v1/recall/transcribe", (route) => {
		uploads++;
		return route.fulfill({ status: 502 });
	});
	await openReview(page);
	const field = page.getByLabel("Your answer");
	await field.fill("Draft");
	const dictate = page.getByRole("button", { name: "Dictate" });
	await dictate.click();
	await expect(page.getByText(/Recording…/)).toBeVisible();
	await page.getByRole("button", { name: "Cancel", exact: true }).click();
	await expect(field).toBeEditable();
	expect(await page.evaluate(() => sessionStorage.getItem("released"))).toBe(
		"ended",
	);
	expect(uploads).toBe(0);
	await dictate.click();
	await page.getByRole("button", { name: "Stop", exact: true }).click();
	await expect(page.getByText(/Couldn’t transcribe/)).toBeVisible();
	expect(uploads).toBe(1);
	await expect(field).toHaveValue("Draft");
	await expect(field).toBeEditable();
});

test("a denied microphone leaves typing available, and passing the question preserves the feed", async ({
	page,
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
			value: async () => {
				throw new DOMException("Denied", "NotAllowedError");
			},
		});
	});
	await openReview(page);
	await page.getByRole("button", { name: "Dictate" }).click();
	await expect(page.getByText(/Microphone blocked/)).toBeVisible();
	await page.getByLabel("Your answer").fill("Draft");
	const next = await page
		.locator('[data-active="true"] + .slide a.primary')
		.getAttribute("href");
	await nextStory(page);
	await expect(page.locator('[data-active="true"] a.primary')).toHaveAttribute(
		"href",
		next!,
	);
	await expect(page.locator(".recall")).toHaveCount(0);
});

test("a contradiction gets corrective feedback with the explanation and source", async ({
	page,
}) => {
	await page.route("**/v1/recall", (route) =>
		route.fulfill({ json: { outcome: "incorrect" } }),
	);
	await openReview(page);
	await page
		.getByLabel("Your answer")
		.fill("They think he is already married.");
	await page.getByRole("button", { name: "Submit" }).click();
	const feedback = page.locator('[data-result="incorrect"]');
	await expect(feedback).toContainText(answer);
	await expect(feedback).toContainText("The neighboring families");
	await expect(
		feedback.getByRole("link", { name: "Revisit passage" }),
	).toBeVisible();
});

test("a paragraph taller than the phone can earn recall after full dwell", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 640 });
	await page.clock.install();
	await page.goto("/idea/beyond-good-and-evil-v1-1");
	const source = page.locator(
		'[data-chapter="beyond-good-and-evil-v1-1"][data-paragraph="1"]',
	);
	await source.evaluate((node) => node.scrollIntoView({ block: "center" }));
	await expect
		.poll(() => source.evaluate((node) => node.getBoundingClientRect().height))
		.toBeGreaterThan(640 / 0.55);
	await expect(source).toBeInViewport();
	await page.clock.runFor(46000);
	await page.getByRole("button", { name: "Back", exact: true }).click();
	await expect(page.locator('[data-active="true"] h1')).toBeVisible();
	await page.clock.fastForward(31000);
	await expect(page.locator(".slide[inert] textarea")).toHaveCount(1);
	await page.keyboard.press("ArrowDown");
	await expect(
		page.getByRole("heading", { name: "What is the first object of inquiry?" }),
	).toBeVisible();
	await page.keyboard.press("ArrowUp");
	await expect(page.locator('[data-active="true"] .copy')).toBeVisible();
});

test("local captions follow the draft and are replaced by one Saaras transcript", async ({
	page,
}) => {
	await syntheticMic(page);
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "userAgent", {
			value: "Test browser with local speech",
		});
		class LocalSpeech {
			processLocally = false;
			interimResults = false;
			onresult?: (event: object) => void;
			static async available() {
				return "available";
			}
			start(track: MediaStreamTrack) {
				if (
					!this.processLocally ||
					!this.interimResults ||
					track.readyState !== "live"
				)
					return;
				const result = this.onresult;
				result?.({
					resultIndex: 0,
					results: [{ isFinal: false, 0: { transcript: "a match" } }],
				});
				setTimeout(
					() =>
						result?.({
							resultIndex: 1,
							results: [
								{ isFinal: true, 0: { transcript: "a husband" } },
								{ isFinal: false, 0: { transcript: "for there" } },
							],
						}),
					500,
				);
			}
			abort() {
				sessionStorage.setItem("local-stopped", "yes");
			}
		}
		Object.defineProperty(window, "SpeechRecognition", { value: LocalSpeech });
	});
	let uploads = 0;
	await page.route("**/v1/recall/transcribe", (route) => {
		uploads++;
		return route.fulfill({
			json: { transcript: "a husband for their daughters." },
		});
	});
	await openReview(page);
	const field = page.getByLabel("Your answer");
	const dictate = page.getByRole("button", { name: "Dictate", exact: true });
	await field.fill("They see");
	await dictate.click();
	await expect(field).toHaveValue("They see a match");
	await page.getByRole("button", { name: "Cancel", exact: true }).click();
	await page.clock.runFor(700);
	await expect(field).toHaveValue("They see");
	expect(uploads).toBe(0);
	await page.evaluate(() => sessionStorage.removeItem("local-stopped"));
	await dictate.click();
	await page.clock.runFor(700);
	await expect(field).toHaveValue("They see a husband for there");
	expect(uploads).toBe(0);
	await page.getByRole("button", { name: "Stop", exact: true }).click();
	await expect(field).toHaveValue("They see a husband for their daughters.");
	await expect(field).toBeEditable();
	expect(uploads).toBe(1);
	expect(
		await page.evaluate(() => sessionStorage.getItem("local-stopped")),
	).toBe("yes");
});

test("Tamil Recall retries without losing the draft and shows localized feedback", async ({
	page,
}, info) => {
	const copy = {
		question: "புதிய குடியிருப்பவரை அக்கம்பக்கத்துக் குடும்பங்கள் எப்படிப் பார்க்கின்றன?",
		captured: "தங்கள் மகள்களில் ஒருவருக்கு வரக்கூடிய மாப்பிள்ளையாக.",
		missing: "அக்கம்பக்கத்துக் குடும்பங்களே அவருக்காக முடிவு செய்துவிட்டன.",
		reason: "ஒரு குடும்பப் பதிவேடு மகளின் எதிர்கால வாய்ப்புகளை எப்படி அளவிடுகிறது?",
	};
	let calls = 0;
	await page.route("**/v1/recall/" + idea + "/ta", (route) => {
		expect(route.request().postData()).toBeNull();
		return ++calls === 1
			? route.fulfill({ status: 503 })
			: route.fulfill({ json: copy });
	});
	await openReview(page, true);
	const card = page.locator(".card.recall");
	await expect(card).toHaveAttribute("lang", "ta");
	const answerField = card.getByLabel("உங்கள் பதில்");
	await answerField.fill(copy.captured);
	await card.getByRole("button", { name: /மீண்டும் முயலுங்கள்/ }).click();
	await expect(card.locator("h1")).toHaveText(copy.question);
	await card.getByRole("button", { name: "பேசிப் பாருங்கள்" }).click();
	const dialog = page.getByRole("dialog", { name: "பேசிப் பாருங்கள்" });
	await expect(dialog.locator(".talk-prompt")).toHaveText(copy.question);
	await dialog.getByRole("button", { name: "உரையாடலை மூடு" }).click();
	await expect(answerField).toHaveValue(copy.captured);
	await page.screenshot({
		path: info.outputPath("tamil.png"),
		animations: "disabled",
	});
	await card.getByRole("button", { name: "அனுப்பு" }).click();
	await expect(card.locator("h2")).toHaveText("கருத்தை நினைவுகூர்ந்தீர்கள்");
	await expect(card.locator(".recall-explanation strong")).toHaveText(
		copy.captured,
	);
	await expect(card.locator(".recall-explanation p").first()).toHaveText(
		copy.missing,
	);
	await expect(
		card.getByRole("link", { name: "பகுதியை மீண்டும் படியுங்கள்" }),
	).toHaveAttribute("href", "/source/" + idea + "/1");
	await expect(card.locator(".related-idea")).toContainText(copy.reason);
	await page.screenshot({
		path: info.outputPath("feedback-ta.png"),
		animations: "disabled",
	});
	expect(calls).toBe(2);
});

test("Later keeps the question due for a future visit without submitting", async ({
	page,
}) => {
	let posts = 0;
	page.on("request", (r) => {
		if (r.url().endsWith("/v1/recall")) posts++;
	});
	await openReview(page);
	await page
		.getByRole("button", { name: "Later", exact: true })
		.click({ timeout: 3000 });
	await expect(page.getByLabel("Your answer")).toHaveCount(0);
	await page.goto("/discover/" + idea);
	await page.clock.runFor(1600);
	await expect(page.locator(".slide[inert] textarea")).toHaveCount(1);
	expect(posts).toBe(0);
});
