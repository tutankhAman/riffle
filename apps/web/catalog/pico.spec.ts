import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import { withReader, syntheticMic } from "./reader-session";

const path = "/volume/pride-and-prejudice-v1-1/0";
const button = (p: Page, name: string) =>
	p.getByRole("button", { name, exact: true });
const response =
	JSON.stringify({
		answer: "The neighbours are interested in his wealth.",
		sources: [{ ordinal: 0, chapter: "Chapter 1" }],
	}) + "\n";
test.beforeEach(async ({ page }) => {
	await page.route("**/v1/pico/features", (r) =>
		r.fulfill({ json: { guest: true, text: true, voice: true } }),
	);
});
test("Pico preserves book geometry, quotes a selection and follows a source", async ({
	page,
}) => {
	let requests = 0;
	await page.route("**/v1/pico", (r) => {
		const body = r.request().postDataJSON();
		expect(body.selection).toBe("good fortune");
		expect(body.end).toBe(89);
		expect(body.privateBook).toBe(false);
		expect(body.voice).toBe(false);
		expect(body.history).toHaveLength(requests++);
		return r.fulfill({ body: response });
	});
	await page.goto(path);
	const p = page.locator('[data-volume="0"]');
	await expect(p).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	const geometry = () =>
		page
			.locator(".volume-text")
			.evaluate((el) => [
				el.scrollTop,
				el.scrollLeft,
				el.clientWidth,
				el.clientHeight,
			]);
	const initial = await geometry();
	await p.evaluate((el) => {
		const node = el.firstChild!;
		const range = new Range();
		const at = node.textContent!.indexOf("good fortune");
		range.setStart(node, at);
		range.setEnd(node, at + 12);
		getSelection()!.removeAllRanges();
		getSelection()!.addRange(range);
	});
	await expect(page.locator(".selection-actions")).toBeVisible();
	await button(page, "Ask Pico").click();
	await expect(page.locator(".pico-panel .pico-mark")).toHaveAttribute(
		"data-pose",
		"scholar",
	);
	await expect(page.locator(".pico-panel blockquote")).toHaveText(
		"good fortune",
	);
	expect(await geometry()).toEqual(initial);
	await button(page, "Explain this passage").click();
	await expect(page.locator(".pico-source")).toBeVisible();
	await page.getByLabel("Message Pico").fill("What tells us that?");
	await button(page, "Send message").click();
	await expect(page.locator(".pico-source")).toHaveCount(2);
	await page.keyboard.press("Escape");
	await expect(page.locator(".pico-panel")).toHaveCount(0);
	expect(await geometry()).toEqual(initial);
	expect(requests).toBe(2);
});
test("Pico stays inside the reader controls and streams incremental text without reflow", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const send = window.fetch;
		window.fetch = Object.assign(
			async (input: RequestInfo | URL, init?: RequestInit) => {
				if (input !== "/v1/pico") return send(input, init);
				return new Response(
					new ReadableStream({
						start(c) {
							const write = (obj: object) =>
								c.enqueue(new TextEncoder().encode(JSON.stringify(obj) + "\n"));
							write({ partial: "The first words" });
							document.addEventListener(
								"finish-pico",
								() => {
									write({
										answer: "The first words of the book.",
										sources: [{ ordinal: 0, chapter: "Chapter 1" }],
									});
									c.close();
								},
								{ once: true },
							);
						},
					}),
				);
			},
			send,
		);
	});
	await page.goto(path);
	await expect(button(page, "Ask Pico")).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	const launch = await button(page, "Ask Pico").boundingBox();
	const book = await page.locator(".volume-text").boundingBox();
	const { width, height } = page.viewportSize()!;
	if (width <= 600) {
		expect(launch!.y + launch!.height).toBeLessThan(book!.y + book!.height);
	} else {
		expect(
			launch!.x >= book!.x + book!.width || launch!.y >= book!.y + book!.height,
		).toBe(true);
	}
	await page.mouse.click(width / 2, height / 2);
	await expect(page.locator(".pico-trigger")).toBeHidden();
	await page.mouse.click(width / 2, height / 2);
	await button(page, "Ask Pico").click();
	await button(page, "Text").click();
	await button(page, "Explain this passage").click();
	await expect(page.locator(".pico-turn.bot p")).toHaveText("The first words");
	const mark = page.locator(".pico-panel .pico-mark");
	await expect(mark).toHaveAttribute("data-pose", "speaking");
	const rect = await page.locator(".pico-panel form").boundingBox();
	await page.evaluate(() => document.dispatchEvent(new Event("finish-pico")));
	await expect(page.locator(".pico-turn.bot p")).toHaveText(
		"The first words of the book.",
	);
	await expect(mark).toHaveAttribute("data-pose", "eureka");
	expect(await page.locator(".pico-panel form").boundingBox()).toEqual(rect);
	await page.locator(".pico-source").click();
	await expect(page.locator(".pico-panel")).toHaveCount(0);
	await expect(page.locator('[data-volume="0"]')).toBeInViewport();
});
test("Pico private books ask permission before sending any excerpts", async ({
	page,
	baseURL,
}) => {
	page.setDefaultTimeout(6500);
	await withReader(page, baseURL, async (owner) => {
		const id = crypto.randomUUID();
		await page.route("**/v1/me/imports/" + id, (r) =>
			r.fulfill({
				json: {
					id,
					title: "Notebook",
					stage: "ready",
					format: "epub",
					blocks: [{ text: "A quiet morning here.", chapter: "Morning" }],
				},
			}),
		);
		let calls = 0;
		await page.route("**/v1/pico", (r) => {
			calls++;
			expect(r.request().headers()["x-reader"]).toBe(owner);
			expect(r.request().headers()["x-pico-consent"]).toBe("sarvam");
			expect(r.request().postDataJSON()).toMatchObject({
				privateBook: true,
				edition: id,
				language: "hi",
			});
			return r.fulfill({ body: response });
		});
		await page.goto("/imports/" + id);
		await button(page, "Ask Pico").click();
		await expect(button(page, "Explain this passage")).toBeDisabled();
		await button(page, "Voice").click();
		await expect(button(page, "Start talking")).toBeDisabled();
		await button(page, "Text").click();
		expect(calls).toBe(0);
		await page.locator(".pico-consent input").click();
		await page.getByLabel("Pico language").selectOption("hi");
		await button(page, "इस अंश को समझाओ।").click();
		await expect(page.locator(".pico-source")).toBeVisible();
		expect(calls).toBe(1);
		await button(page, "Close Pico").click();
		await button(page, "Ask Pico").click();
		await expect(page.locator(".pico-consent input")).not.toBeChecked();
	});
});
test("voice keeps both speakers beyond a minute, ignores silent frames and releases the mic", async ({
	page,
}) => {
	await syntheticMic(page);
	await page.clock.install();
	await page.addInitScript(() => {
		const create = AudioContext.prototype.createOscillator;
		AudioContext.prototype.createOscillator = function () {
			const osc = create.call(this);
			osc.frequency.value = 0;
			return osc;
		};
	});
	let ws: WebSocketRoute | undefined;
	let renewals = 0;
	let ticket = crypto.randomUUID();
	await page.routeWebSocket("wss://call.sarvam.ai/pico", (s) => {
		ws = s;
		s.onMessage(() => {});
	});
	await page.route("**/v1/pico/minute", (r) => {
		expect(r.request().headers()["x-pico-minute"]).toBe(ticket);
		renewals++;
		ticket = crypto.randomUUID();
		return r.fulfill({ status: 204, headers: { "x-pico-minute": ticket } });
	});
	await page.route("**/v1/pico", (r) =>
		r.fulfill({
			json: {
				url: "wss://call.sarvam.ai/pico",
				minute: ticket,
				question: "What’s on your mind?",
				variables: { book_title: "Pride and Prejudice" },
				language: "en",
			},
		}),
	);
	await page.goto(path);
	await button(page, "Ask Pico").click();
	await expect(button(page, "Voice")).toHaveAttribute("aria-pressed", "true");
	expect(
		await page.evaluate(() => sessionStorage.getItem("started")),
	).toBeNull();
	await button(page, "Start talking").click();
	await expect(page.getByText("Listening…")).toBeVisible();
	const say = (role: string, content: string) =>
		ws!.send(
			JSON.stringify({ type: "server.event.transcription", role, content }),
		);
	for (let i = 1; i <= 3; i++) {
		if (i === 3) {
			const renewed = page.waitForResponse("**/v1/pico/minute");
			await page.clock.runFor(15500);
			await renewed;
			await page.clock.runFor(5500);
		} else await page.clock.runFor(21000);
		say("user", "Question " + i);
		say("bot", "Reply " + i);
		await expect(page.getByText("Reply " + i)).toBeVisible();
	}
	expect(renewals).toBe(1);
	await expect(page.locator(".pico-turn")).toHaveCount(6);
	await page.clock.runFor(50000);
	say("bot", "Still there?");
	ws!.send(
		JSON.stringify({
			type: "server.media.audio_chunk",
			sample_rate: 8000,
			status: "pending",
			audio_base64: "/3//fw==",
		}),
	);
	const renewed = page.waitForResponse("**/v1/pico/minute");
	await page.clock.runFor(4500);
	await renewed;
	await page.clock.runFor(6500);
	await expect(
		page.getByText("Call ended after a minute of silence."),
	).toBeVisible();
	expect(await page.evaluate(() => sessionStorage.getItem("released"))).toBe(
		"ended",
	);
});

test("an interrupted stream restores the draft and long words stay inside the pane", async ({
	page,
}) => {
	let first = true;
	await page.route("**/v1/pico", (route) => {
		if (first) {
			first = false;
			return route.fulfill({ body: response });
		}
		return route.fulfill({ body: '{"partial":"Reading"}\n{"error":true}\n' });
	});
	await page.goto("/volume/meditations-v1-1/0");
	await button(page, "Ask Pico").click();
	await button(page, "Text").click();
	await button(page, "Explain this passage").click();
	await expect(page.locator(".pico-turn.bot")).toContainText("wealth");
	const draft = page.getByLabel("Message Pico");
	const question = "Which idea is this? " + "अ".repeat(500);
	await draft.fill(question);
	await button(page, "Send message").click();
	await expect(page.locator(".pico-notice")).toContainText("retry");
	await expect(draft).toHaveValue(question);
	await expect(page.locator(".pico-turn")).toHaveCount(2);
	await expect(page.locator(".pico-turn.bot")).toContainText("wealth");
	expect(
		await page
			.locator(".pico-panel")
			.evaluate((el) => el.scrollWidth - el.clientWidth),
	).toBe(0);
});
test("closing Pico cancels the live session and does not retain the conversation", async ({
	page,
}) => {
	await syntheticMic(page);
	await page.routeWebSocket("wss://call.sarvam.ai/pico", (socket) =>
		socket.onMessage((raw) => {
			if (JSON.parse(raw.toString()).type === "client.action.interaction_start")
				socket.send(
					JSON.stringify({
						type: "server.event.transcription",
						role: "user",
						content: "One private question",
					}),
				);
		}),
	);
	await page.route("**/v1/pico", (r) =>
		r.fulfill({
			json: {
				url: "wss://call.sarvam.ai/pico",
				minute: crypto.randomUUID(),
				question: "What’s on your mind?",
				variables: { book_title: "Meditations" },
				language: "en",
			},
		}),
	);
	await page.goto("/volume/meditations-v1-1/0");
	await button(page, "Ask Pico").click();
	await expect(button(page, "Voice")).toHaveAttribute("aria-pressed", "true");
	await button(page, "Start talking").click();
	await expect(page.getByText("One private question")).toBeVisible();
	await button(page, "Close Pico").click();
	await expect
		.poll(() => page.evaluate(() => sessionStorage.getItem("released")))
		.toBe("ended");
	await button(page, "Ask Pico").click();
	await expect(page.getByText("One private question")).toHaveCount(0);
});

test("Pico greets without calling Sarvam, fades, repeats and respects dismissal", async ({
	page,
}) => {
	await page.clock.install();
	let traffic = 0;
	page.on("request", (req) => {
		if (req.url().includes("/v1/pico")) traffic++;
	});
	await page.goto(path);
	await expect(page.locator(".pico-trigger")).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	const measure = () =>
		page
			.locator(".volume-text")
			.evaluate((el) => [
				el.clientWidth,
				el.clientHeight,
				el.scrollLeft,
				el.scrollTop,
			]);
	const before = await measure();
	await page.clock.fastForward(1200);
	await expect(button(page, "Recap so far?")).toBeVisible();
	const dock = page.locator(".audio-dock");
	if (await dock.isVisible()) {
		const audio = await dock.boundingBox(),
			prompt = await page.locator(".pico-invite").boundingBox();
		expect(audio!.x + audio!.width).toBeLessThanOrEqual(prompt!.x);
	}
	await page.clock.fastForward(8000);
	await expect(page.locator(".pico-invite")).toHaveCount(0);
	expect(await measure()).toEqual(before);
	await page.clock.fastForward(171500);
	await expect(button(page, "Any questions?")).toBeVisible();
	await button(page, "Dismiss Pico prompts").click();
	await page.clock.fastForward(180100);
	expect(traffic).toBe(0);
	await expect(page.locator(".pico-invite")).toHaveCount(0);
	await expect(button(page, "Ask Pico")).toBeVisible();
	expect(await measure()).toEqual(before);
});
test("a greeting can open chat and a selection suppresses it", async ({
	page,
}) => {
	await page.goto(path);
	await button(page, "Recap so far?").click();
	await expect(page.getByRole("dialog", { name: "Ask Pico" })).toBeVisible();
	await button(page, "Close Pico").click();
	await page.goto("/volume/meditations-v1-1/0");
	await expect(button(page, "Recap so far?")).toBeVisible();
	await page.locator('[data-volume="0"]').evaluate((p) => {
		const range = document.createRange();
		range.selectNodeContents(p);
		getSelection()!.removeAllRanges();
		getSelection()!.addRange(range);
	});
	await expect(page.locator(".pico-invite")).toHaveCount(0);
	await expect(page.locator(".selection-actions")).toBeVisible();
});

test("Pico opens beside a chapter heading on short landscape screens", async ({
	page,
}) => {
	await page.setViewportSize({ width: 640, height: 320 });
	await page.goto(path);
	await button(page, "Ask Pico").click();
	await expect(page.locator(".pico-panel")).toBeVisible();
});

test("Pico dozes, wakes and keeps spoilers quiet", async ({ page }) => {
	await page.clock.install();
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/v1/pico", async (route) => {
		await gate;
		await route.fulfill({
			body:
				JSON.stringify({
					answer: "Let’s leave that for the next chapter.",
					sources: [],
				}) + "\n",
		});
	});
	await page.goto(path);
	const mark = page.locator(".pico-trigger .pico-mark");
	await expect(mark).toBeVisible();
	await expect(mark).toHaveAttribute("data-pose", "scholar");
	await page.clock.fastForward(1200);
	await button(page, "Dismiss Pico prompts").click();
	await expect(page.locator(".pico-invite")).toHaveCount(0);
	await page.clock.runFor(250);
	await page.clock.fastForward(61000);
	await expect(mark).toHaveAttribute("data-pose", "sleepy");
	await button(page, "Ask Pico").click();
	const chat = page.locator(".pico-panel .pico-mark");
	await expect(chat).toHaveAttribute("data-pose", "listening");
	await button(page, "Text").click();
	await page.getByLabel("Message Pico").fill("What happens next?");
	await button(page, "Send message").click();
	await expect(chat).toHaveAttribute("data-pose", "thinking");
	release();
	await expect(chat).toHaveAttribute("data-pose", "shhh");
});

async function mockPicoCall(page: Page) {
	let ws: WebSocketRoute | undefined;
	await page.routeWebSocket("wss://call.sarvam.ai/pico", (s) => {
		ws = s;
		s.onMessage(() => {});
	});
	await page.route("**/v1/pico", (r) =>
		r.fulfill({
			json: {
				url: "wss://call.sarvam.ai/pico",
				minute: crypto.randomUUID(),
				question: "Ready?",
				variables: { book_title: "Pride and Prejudice" },
				language: "en",
			},
		}),
	);
	return (message: string) => {
		if (!ws) throw new Error("Pico socket has not connected");
		ws.send(message);
	};
}

test("live captions reconcile both speakers in place and keep the sheet stable", async ({
	page,
}) => {
	await syntheticMic(page);
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "userAgent", {
			value: "Test browser with installed speech pack",
		});
		class LocalSpeech {
			processLocally = false;
			static async available() {
				return "available";
			}
			onresult?: (event: object) => void;
			start(track: MediaStreamTrack) {
				window.addEventListener("late-interim", () =>
					this.onresult?.({
						resultIndex: 0,
						results: [[{ transcript: "Who is Mr" }]],
					}),
				);
				if (this.processLocally && track.readyState === "live")
					this.onresult?.({
						resultIndex: 0,
						results: [[{ transcript: "Who" }]],
					});
			}
			abort() {
				sessionStorage.setItem("captions", "closed");
			}
		}
		Object.defineProperty(window, "SpeechRecognition", { value: LocalSpeech });
	});
	const send = await mockPicoCall(page);
	await page.goto(path);
	await button(page, "Ask Pico").click();
	await button(page, "Start talking").click();
	await expect(page.getByText("Listening…")).toBeVisible();
	const sheet = page.locator(".pico-panel");
	await expect(sheet).toHaveCSS("transform", "none");
	const rect = await sheet.boundingBox();
	const view = page.viewportSize()!;
	if (view.width === 390) expect(rect!.height).toBe(view.height / 2);
	const event = (data: object) => send(JSON.stringify(data));
	const user = (content: string, is_final: boolean) =>
		event({
			type: "server.event.transcription",
			role: "user",
			content,
			is_final,
		});
	await expect(sheet.locator(".user")).toHaveText("Who");
	user("Who is", false);
	await expect(sheet.locator(".user p")).toHaveText("Who is");
	user("Who is Mr Ben", false);
	await expect(sheet.locator(".user p")).toHaveText("Who is Mr Ben");
	user("Who is Mr Bennet?", true);
	const chunk = (text: string, status = "pending") =>
		event({ type: "server.media.text_chunk", text, status });
	chunk("He is");
	await expect(sheet.locator(".bot p")).toHaveText("He is");
	chunk(" Elizabeth’s");
	await expect(sheet.locator(".bot p")).toHaveText("He is Elizabeth’s");
	chunk(" father", "completed");
	event({
		type: "server.event.transcription",
		role: "bot",
		content: "He is Elizabeth’s father.",
	});
	await expect(sheet.locator(".bot p")).toHaveText("He is Elizabeth’s father.");
	await page.evaluate(() => window.dispatchEvent(new Event("late-interim")));
	await expect(sheet.locator(".user")).toHaveCount(1);
	await expect(sheet.locator(".user p")).toHaveText("Who is Mr Bennet?");
	expect(await sheet.boundingBox()).toEqual(rect);
	user("What else?", true);
	chunk("This is an incomplete reply");
	await expect(sheet.locator(".bot p").last()).toHaveText(
		"This is an incomplete reply",
	);
	await button(page, "End conversation").click();
	expect(await page.evaluate(() => sessionStorage.getItem("captions"))).toBe(
		"closed",
	);
	await button(page, "Text").click();
	await expect(sheet.locator(".pico-turn")).toHaveCount(4);
	await page.route("**/v1/pico", (route) => route.fulfill({ body: response }));
	await page.getByLabel("Message Pico").fill("Tell me more.");
	const posted = page.waitForRequest("**/v1/pico");
	await button(page, "Send message").click();
	expect((await posted).postDataJSON().history).toEqual([
		{ question: "Who is Mr Bennet?", answer: "He is Elizabeth’s father." },
	]);
});

test("Pico follows the latest reply until the reader scrolls back", async ({
	page,
}, info) => {
	await syntheticMic(page);
	const send = await mockPicoCall(page);
	await page.goto(path);
	await button(page, "Ask Pico").click();
	const sheet = page.locator(".pico-panel"),
		log = sheet.locator(".pico-log");
	await expect(sheet).toHaveCSS("transform", "none");
	const before = await sheet.boundingBox();
	const shot = async (name: string) => {
		await page.screenshot({ path: info.outputPath(name + ".png") });
		expect(await sheet.boundingBox()).toEqual(before);
	};
	await shot("ready");
	await button(page, "Start talking").click();
	await expect(sheet.locator("h3")).toHaveText("Listening…");
	await shot("listening");
	const say = (role: string, content: string, is_final = true) =>
		send(
			JSON.stringify({
				type: "server.event.transcription",
				role,
				content,
				is_final,
			}),
		);
	const q = "Why does Mrs Bennet care about the new neighbour?";
	say("user", q, false);
	await expect(log.locator(".user p")).toHaveText(q);
	await shot("question");
	say("user", q);
	const answer =
		"She hopes one of her daughters will marry him. His fortune makes him an attractive match.";
	say("bot", answer);
	await expect(log.locator(".bot p")).toHaveText("She hopes one");
	await expect(sheet.locator(".pico-state")).toHaveText("Pico is replying…");
	await shot("responding");
	await expect(log.locator(".bot p")).toHaveText(answer);
	await expect(sheet.locator(".pico-state")).toHaveText("Listening…");
	await shot("answered");
	for (let i = 0; i < 8; i++) {
		say("user", "What about paragraph " + (i + 1) + "?");
		send(
			JSON.stringify({
				type: "server.media.text_chunk",
				text: "In this passage, ",
				status: "pending",
			}),
		);
		send(
			JSON.stringify({
				type: "server.media.text_chunk",
				text: "Mr Bennet is teasing his wife.",
				status: "completed",
			}),
		);
	}
	await expect(log.locator(".pico-turn")).toHaveCount(18);
	const gap = () =>
		log.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
	await expect.poll(gap).toBeLessThan(2);
	await shot("history");
	await log.evaluate((el) => {
		el.scrollTop = 0;
	});
	await expect(log).not.toHaveAttribute("data-scrolled", "");
	say("user", "Is this ironic?");
	await expect(log.locator(".pico-turn")).toHaveCount(19);
	expect(await log.evaluate((el) => el.scrollTop)).toBe(0);
	await log.evaluate((el) => {
		el.scrollTop = el.scrollHeight;
	});
	await expect(log).toHaveAttribute("data-scrolled", "");
	say("bot", "Yes, it is.");
	await expect(log.locator(".pico-turn")).toHaveCount(20);
	await expect.poll(gap).toBeLessThan(2);
	await button(page, "End conversation").click();
	await button(page, "Text").click();
	await expect(log.locator(".pico-turn")).toHaveCount(20);
	await shot("text");
	await button(page, "Close Pico").click();
	await expect(sheet).toHaveCount(0);
});

test("Pico holds the speaking label across audio gaps and releases it on interruption", async ({
	page,
}) => {
	await syntheticMic(page);
	await page.clock.install();
	const send = await mockPicoCall(page);
	await page.goto(path);
	await button(page, "Ask Pico").click();
	await button(page, "Start talking").click();
	const label = page.locator(".pico-panel h3");
	await expect(label).toHaveText("Listening…");
	const audio = () =>
		send(
			JSON.stringify({
				type: "server.media.audio_chunk",
				sample_rate: 8000,
				status: "pending",
				audio_base64: "/3//fw==",
			}),
		);
	audio();
	await expect(label).toHaveText("Pico is speaking…");
	await page.clock.runFor(280);
	await expect(label).toHaveText("Pico is speaking…");
	audio();
	await page.clock.runFor(350);
	await expect(label).toHaveText("Pico is speaking…");
	await page.clock.runFor(700);
	await expect(label).toHaveText("Listening…");
	audio();
	await expect(label).toHaveText("Pico is speaking…");
	send(JSON.stringify({ type: "server.event.user_interrupt" }));
	await expect(label).toHaveText("Listening…", { timeout: 400 });
	await button(page, "End conversation").click();
	await expect(page.locator(".pico-notice")).toHaveText("Call ended.");
});

test("the Scholar pill reopens from an interrupted exit and releases modal focus immediately", async ({
	page,
}) => {
	await page.goto(path);
	const trigger = button(page, "Ask Pico");
	await expect(trigger).toBeVisible();
	await expect(trigger.locator(".pico-mark")).toHaveAttribute(
		"data-pose",
		"scholar",
	);
	const dialog = page.locator("dialog.pico-panel");
	for (const fraction of [0.3, 0.7]) {
		await trigger.evaluate((el) => (el as HTMLButtonElement).click());
		const sample = async (position: number) =>
			dialog.evaluate((el, t) => {
				const animation = el.getAnimations()[0]!;
				animation.pause();
				animation.currentTime =
					Number(animation.effect!.getTiming().duration) * t;
				return Number(getComputedStyle(el).opacity);
			}, position);
		const opened = await sample(fraction);
		await dialog
			.locator(".volume-icon")
			.evaluate((el) => (el as HTMLButtonElement).click());
		const exitStart = await sample(0);
		expect(exitStart).toBeCloseTo(opened, 2);
		expect(await dialog.evaluate((el) => el.matches(":modal"))).toBe(false);
		const closing = await sample(fraction);
		await trigger.evaluate((el) => (el as HTMLButtonElement).click());
		const reopened = await sample(0);
		expect(reopened).toBeCloseTo(closing, 2);
		await page.keyboard.press("Escape");
		await expect(dialog).toHaveCount(0);
		await expect(trigger).toBeFocused();
	}
	await page.emulateMedia({ reducedMotion: "reduce" });
	await trigger.click();
	await expect(dialog).toHaveCSS("transform", "none");
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
});

test("a denied microphone returns to the existing text draft", async ({
	page,
}) => {
	await page.addInitScript(() =>
		Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
			value: async () => {
				throw new DOMException("Permission denied", "NotAllowedError");
			},
		}),
	);
	await page.goto(path);
	await button(page, "Ask Pico").click();
	await button(page, "Text").click();
	const draft = page.getByLabel("Message Pico");
	await draft.fill("Why does the family care?");
	await button(page, "Voice").click();
	await button(page, "Start talking").click();
	await expect(draft).toHaveValue("Why does the family care?", {
		timeout: 4500,
	});
	await expect(button(page, "Send message")).toBeEnabled();
});
