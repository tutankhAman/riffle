import { pickLanguage } from "./pick-language";
import { syntheticMic, withReader } from "./reader-session";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

const id = "pride-and-prejudice-v1-1";
const book = "/book/" + id;
const start = "/volume/" + id + "/0";
const paragraph =
	"It is a truth universally acknowledged, that a single man in possession of a good fortune must be in want of a wife.";
const thought = "यह उनकी इच्छा है, उसकी नहीं।";
const button = (p: Page, name: string) =>
	p.getByRole("button", { name, exact: true });
async function capture(page: Page, info: TestInfo, name: string) {
	if (process.env.RIFFLE_RECORD)
		await page.screenshot({
			path: info.outputPath(name + ".png"),
			animations: "disabled",
		});
}
async function select(page: Page, block: number, phrase: string) {
	await page.locator('[data-volume="' + block + '"]').evaluate((p, text) => {
		const at = (p.textContent ?? "").indexOf(text);
		if (at === -1) throw Error("Missing source text");
		const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
		let read = 0;
		const range = document.createRange();
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			const next = read + (node.textContent?.length ?? 0);
			if (read <= at && next > at) range.setStart(node, at - read);
			if (read < at + text.length && next >= at + text.length) {
				range.setEnd(node, at + text.length - read);
				break;
			}
			read = next;
		}
		const selection = window.getSelection();
		selection?.removeAllRanges();
		selection?.addRange(range);
	}, phrase);
	await expect(
		page.getByRole("group", { name: "Selected text" }),
	).toBeVisible();
}

test("both preview recordings are opt-in, stop on leaving the book and earn no reading time", async ({
	page,
}, info) => {
	await page.goto(book);
	const player = page.locator(".book-preview audio");
	await expect(player).toHaveCount(1);
	await expect(player).toHaveJSProperty("paused", true);
	await capture(page, info, "book");
	await page.getByRole("button", { name: /^Preview ·/ }).click();
	await expect
		.poll(() => player.evaluate((a: HTMLAudioElement) => a.currentTime))
		.toBeGreaterThan(0);
	const english = await player.elementHandle();
	await page.getByLabel("Preview language").selectOption("hi");
	await expect
		.poll(() => english?.evaluate((a: HTMLAudioElement) => a.paused))
		.toBe(true);
	await page.getByText("Transcript", { exact: true }).click();
	await expect(page.locator(".book-preview p")).toContainText("जेन ऑस्टिन");
	await page.getByRole("button", { name: /^Preview ·/ }).click();
	await expect
		.poll(() => player.evaluate((a: HTMLAudioElement) => a.currentTime))
		.toBeGreaterThan(0);
	const hindi = await player.elementHandle();
	// Navigate inside the app so the original audio element remains observable.
	if (info.project.name === "phone")
		await page.getByRole("link", { name: "Profile", exact: true }).click();
	await page.getByRole("link", { name: "Reading stats", exact: true }).click();
	await expect(page.locator(".this-week")).toContainText("No reading");
	await expect
		.poll(() => hindi?.evaluate((a: HTMLAudioElement) => a.paused))
		.toBe(true);
});

test("single-block selection preserves native copy and every comparison keeps the original reading position", async ({
	page,
}, info) => {
	await page.goto(start);
	const text = page.locator(".volume-text");
	await expect(text).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	const position = () => text.evaluate((el) => [el.scrollLeft, el.scrollTop]);
	const before = await position();
	await select(page, 0, paragraph);
	expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
		paragraph,
	);
	await capture(page, info, "selection");
	await button(page, "Translate").click();
	const copy = page.locator(".compare-copy");
	await expect(copy).toContainText("दौलतमंद");
	await capture(page, info, "compare");
	const audio = page.locator(".compare-audio audio");
	const time = () => audio.evaluate((a: HTMLAudioElement) => a.currentTime);
	let previous: Awaited<ReturnType<typeof audio.elementHandle>> | undefined;
	for (const [locale, expected] of Object.entries({
		hi: /\p{Script=Devanagari}/u,
		bn: /\p{Script=Bengali}/u,
		ta: /\p{Script=Tamil}/u,
		te: /\p{Script=Telugu}/u,
		kn: /\p{Script=Kannada}/u,
		ml: /\p{Script=Malayalam}/u,
		mr: /\p{Script=Devanagari}/u,
		gu: /\p{Script=Gujarati}/u,
		pa: /\p{Script=Gurmukhi}/u,
		od: /\p{Script=Oriya}/u,
	})) {
		if (locale !== "hi") await pickLanguage(page, locale, true);
		await expect(copy).toHaveAttribute("lang", locale === "od" ? "or" : locale);
		await expect(copy).toHaveText(expected);
		if (previous)
			expect(await previous.evaluate((a: HTMLAudioElement) => a.paused)).toBe(
				true,
			);
		await expect(audio).toHaveAttribute("src", new RegExp("/" + locale + "-"));
		await expect(audio).toHaveJSProperty("paused", true);
		await page.getByRole("button", { name: /^Listen in / }).click();
		await expect.poll(time).toBeGreaterThan(0);
		await page.getByRole("button", { name: /^Pause in / }).click();
		await expect(audio).toHaveJSProperty("paused", true);
		const stopped = await time();
		await page.getByRole("button", { name: /^Resume in / }).click();
		await expect.poll(time).toBeGreaterThan(stopped);
		previous = await audio.elementHandle();
	}
	await page.keyboard.press("Escape");
	await expect(page.locator(".passage-panel")).toHaveCount(0);
	expect(await previous?.evaluate((a: HTMLAudioElement) => a.paused)).toBe(
		true,
	);
	expect(await position()).toEqual(before);
	await expect(page.locator('[data-volume="0"]')).toHaveText(paragraph);
});

test("a missing comparison recording leaves the translated passage readable", async ({
	page,
}) => {
	await page.route("**/public-audio/comparisons/hi-*.mp3", (route) =>
		route.fulfill({ status: 404 }),
	);
	await page.goto(start);
	await select(page, 0, paragraph);
	await button(page, "Translate").click();
	await button(page, "Listen in Hindi").click();
	await expect(page.getByText("Recording unavailable.")).toBeVisible();
	await expect(page.locator(".compare-copy")).toContainText("दौलतमंद");
	await pickLanguage(page, "bn", true);
	await expect(button(page, "Listen in Bengali")).toBeVisible();
});

test("a note survives reload and resize, reopens the exact source, and can be edited and deleted", async ({
	page,
}, info) => {
	await page.goto(start);
	await page.locator('[data-volume="0"]').waitFor();
	const phrase = "possession of a good fortune";
	await select(page, 0, phrase);
	await button(page, "Add note").click();
	await expect(page.locator(".passage-panel blockquote")).toHaveText(phrase);
	await page.getByLabel("Your note").fill(thought);
	await capture(page, info, "note");
	await button(page, "Save note").click();
	await expect(page.getByText("Note saved to Library")).toBeVisible();
	await page.reload();
	await page.goto("/library");
	const notes = page.locator(".book-notes");
	await notes.locator("summary").click();
	await expect(notes).toContainText(thought);
	await expect(notes.locator("blockquote")).toHaveText(phrase);
	await capture(page, info, "library");
	await button(page, "Edit note").click();
	await page.getByLabel("Edit note").fill("Fortune means wealth here.");
	await button(page, "Save changes").click();
	await expect(notes.locator("li p")).toHaveText("Fortune means wealth here.");
	await expect(notes.locator("blockquote")).toHaveText(phrase);
	await notes.locator("summary").click();
	await button(page, "Notes").click();
	await page.locator(".cover-grid button").first().click();
	await expect(notes.locator("blockquote")).toBeInViewport();
	await page.setViewportSize(
		page.viewportSize()!.width > 500
			? { width: 375, height: 812 }
			: { width: 1200, height: 790 },
	);
	await notes.getByRole("link", { name: "Open passage" }).click();
	await expect(page.locator("mark.card-excerpt")).toHaveText(phrase);
	await expect(page.locator("mark.card-excerpt")).toBeInViewport();
	await page.reload();
	await expect(page.locator("mark.card-excerpt")).toHaveText(phrase);
	await page.goto("/library");
	await notes.locator("summary").click();
	await button(page, "Delete note").click();
	await button(page, "Confirm deletion").click();
	await expect(notes).toHaveCount(0);
});

test("a keyboard note stays private until a delayed response and weekly review can resume the book", async ({
	page,
}, info) => {
	const requests: string[] = [];
	page.on("request", (r) => {
		if (r.method() === "POST" && r.url().endsWith("/v1/recall"))
			requests.push(r.postData() ?? "");
	});
	await page.clock.install();
	await page.goto("/read/" + id);
	await expect(page.locator('[data-volume="0"]')).toBeInViewport();
	await button(page, "Passage tools").focus();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("dialog", { name: "This page" })).toBeVisible();
	await page
		.getByRole("combobox", { name: "Paragraph", exact: true })
		.selectOption("0");
	await button(page, "Add note").click();
	await page.getByLabel("Your note").fill(thought);
	await button(page, "Save note").click();
	await expect(page.getByText("Note saved to Library")).toBeVisible();
	await page.clock.runFor(9600);
	await page.goto("/stats");
	const week = page.locator(".this-week");
	await expect(week).toContainText(/1 of the last 7 days/);
	await expect(week.getByRole("link", { name: /Resume/ })).toBeVisible();
	await page.clock.fastForward(32000);
	await expect(
		week.getByRole("button", { name: /Recall.*Pride/ }),
	).toBeVisible();
	await capture(page, info, "stats");
	await week.getByRole("button", { name: /Recall.*Pride/ }).click();
	await expect(page.getByLabel("Your answer")).toBeVisible();
	await expect(page.getByText(thought)).toHaveCount(0);
	await capture(page, info, "recall");
	await button(page, "Talk it through").click();
	await page.getByLabel("Conversation language").selectOption("hi");
	await expect(page.locator(".talk-prompt")).toContainText("किरायेदार");
	await button(page, "Hear question").click();
	await expect
		.poll(() =>
			page
				.locator(".talk-panel audio")
				.evaluate((a: HTMLAudioElement) => a.currentTime),
		)
		.toBeGreaterThan(0);
	await page.getByLabel("Your words").fill("A potential husband.");
	await button(page, "One more question").click();
	await expect(page.locator(".talk-prompt")).toContainText("अंश");
	await capture(page, info, "talk");
	await page
		.getByLabel("Your words")
		.fill("A possible husband for one of their daughters.");
	await button(page, "Use draft").click();
	expect(requests).toHaveLength(0);
	await expect(page.getByLabel("Your answer")).toHaveValue(
		"A possible husband for one of their daughters.",
	);
	await button(page, "Submit").click();
	await expect(page.locator(".earlier-thought p")).toHaveText(thought);
	await expect(page.locator(".earlier-thought blockquote")).toHaveText(
		paragraph,
	);
	expect(requests.map((r) => JSON.parse(r))).toEqual([
		{ idea: id, answer: "A possible husband for one of their daughters." },
	]);
	await expect(
		page.getByRole("link", { name: /Related passage/ }),
	).toBeVisible();
	await capture(page, info, "reflection");
	await page
		.getByRole("link", { name: "Continue reading", exact: true })
		.click();
	await expect(page.locator('[data-volume="0"]')).toBeInViewport();
});

test("a late comparison cannot replace a new language or move the source", async ({
	page,
}) => {
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/v1/reading/compare", async (route) => {
		if (route.request().postDataJSON().target === "hi") {
			await gate;
			return route.fulfill({ json: { text: "stale" } });
		}
		return route.continue();
	});
	await page.goto(start);
	await expect(page.locator('[data-volume="0"]')).toBeInViewport();
	await select(page, 0, paragraph);
	const pending = page.waitForRequest("**/v1/reading/compare");
	await button(page, "Translate").click();
	await pending;
	await pickLanguage(page, "ta", true);
	await expect(page.locator(".compare-copy")).toHaveText(/\p{Script=Tamil}/u);
	release();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(page.locator('[data-volume="0"]')).toBeInViewport();
	await expect(page.getByText("stale")).toHaveCount(0);
});

test("signed-in spoken notes stop on cancellation and are erased on account deletion", async ({
	page,
	baseURL,
}) => {
	await syntheticMic(page);
	await page.route("**/v1/reading/features", (r) =>
		r.fulfill({ json: { dictate: true, speech: true, conversation: false } }),
	);
	await withReader(page, baseURL, async (owner, password) => {
		let uploads = 0;
		await page.route("**/v1/notes/dictate", (r) => {
			const req = r.request();
			expect(req.headers()["x-reader"]).toBe(owner);
			expect(req.headers()["x-book"]).toBe("pride-and-prejudice");
			expect(req.headers()["content-type"]).toContain("audio/webm");
			expect(req.postDataBuffer()?.byteLength).toBeGreaterThan(0);
			uploads++;
			return r.fulfill({ json: { transcript: thought } });
		});
		await page.goto(start);
		await expect(page.locator('[data-volume="0"]')).toBeInViewport();
		await select(page, 0, "a good fortune");
		await button(page, "Add note").click();
		const field = page.getByLabel("Your note");
		await field.fill("Draft");
		await button(page, "Dictate").click();
		await button(page, "Cancel").click();
		await expect(field).toHaveValue("Draft");
		expect(uploads).toBe(0);
		expect(await page.evaluate(() => sessionStorage.getItem("released"))).toBe(
			"ended",
		);
		await button(page, "Dictate").click();
		await button(page, "Stop").click();
		await expect(field).toHaveValue("Draft " + thought);
		await field.fill(thought);
		await button(page, "Save note").click();
		await expect(page.getByText("Note saved to Library")).toBeVisible();
		expect(uploads).toBe(1);
		await page.goto("/library");
		await page.locator(".book-notes summary").click();
		await expect(page.locator(".book-notes li p")).toHaveText(thought);
		const noteUrl = await page
			.getByRole("link", { name: "Open passage" })
			.getAttribute("href");
		expect(noteUrl).toContain("?note=");
		await page.goto("/profile");
		await page.getByText("Delete account", { exact: true }).click();
		await page.getByLabel("Password", { exact: true }).fill(password);
		await page.getByText("Permanently delete account").click();
		await expect(
			page.getByRole("heading", { name: "Guest reader" }),
		).toBeVisible();
		await page.goto(noteUrl!);
		await expect(page.getByText(/This note is unavailable/)).toBeVisible();
		const exists = await page.evaluate(async (key) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const r = indexedDB.open("riffle-guest");
				r.onsuccess = () => resolve(r.result);
				r.onerror = () => reject(r.error);
			});
			try {
				return await new Promise<boolean>((resolve, reject) => {
					const q = db.transaction("activity").objectStore("activity").get(key);
					q.onsuccess = () => resolve(q.result !== undefined);
					q.onerror = () => reject(q.error);
				});
			} finally {
				db.close();
			}
		}, "notes:v1:account:" + owner);
		expect(exists).toBe(false);
	});
});

test("older notes recover their quote once and keep it while offline", async ({
	page,
}) => {
	await page.goto(start);
	await select(page, 0, "good fortune");
	await button(page, "Add note").click();
	await page.getByLabel("Your note").fill(thought);
	await button(page, "Save note").click();
	await expect(page.getByText("Note saved to Library")).toBeVisible();
	await page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const r = indexedDB.open("riffle-guest");
			r.onsuccess = () => resolve(r.result);
			r.onerror = () => reject(r.error);
		});
		const key = "notes:v1:guest";
		const tx = db.transaction("activity", "readwrite");
		const store = tx.objectStore("activity");
		const r = store.get(key);
		r.onsuccess = () => {
			const data = r.result;
			delete data.notes[0].quote;
			store.put(data, key);
		};
		await new Promise<void>((ok, fail) => {
			tx.oncomplete = () => ok();
			tx.onabort = () => fail(tx.error);
		});
		db.close();
	});
	await page.reload();
	await page.goto("/library");
	const notes = page.locator(".book-notes");
	await notes.locator("summary").click();
	await expect(notes.locator("blockquote")).toHaveText("good fortune");
	await expect(notes.locator("li p")).toHaveText(thought);
	await page.route("**/v1/editions/**/volume**", (r) => r.abort());
	await page.reload();
	await notes.locator("summary").click();
	await expect(notes.locator("blockquote")).toHaveText("good fortune");
});

test("a translated note quotes only the selected words and links to the original paragraph", async ({
	page,
}) => {
	await page.route("**/v1/audio/**/hi?part=translation**", (r) =>
		r.fulfill({ json: { text: "पुस्तक का पहला वाक्य बहुत सुंदर था।" } }),
	);
	await page.goto(start);
	await expect(page.locator('[data-volume="0"]')).toBeVisible();
	await pickLanguage(page, "hi");
	await expect(page.locator('[data-volume="0"]')).toHaveAttribute("lang", "hi");
	await select(page, 0, "पहला वाक्य");
	await button(page, "Add note").click();
	await expect(page.locator(".passage-panel blockquote")).toHaveText(
		"पहला वाक्य",
	);
	await page.getByLabel("Your note").fill("First line");
	await button(page, "Save note").click();
	await expect(page.getByText("Note saved to Library")).toBeVisible();
	await page.goto("/library");
	const notes = page.locator(".book-notes");
	await notes.locator("summary").click();
	await expect(notes.locator("blockquote")).toHaveText("पहला वाक्य");
	await expect(notes.locator("blockquote")).toHaveAttribute("lang", "hi");
	await notes.getByRole("link", { name: "Open passage" }).click();
	await expect(page.locator("mark.card-excerpt").first()).toContainText(
		"universally",
	);
});
