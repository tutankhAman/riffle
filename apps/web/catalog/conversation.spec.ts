import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import { followUp } from "@riffle/core/conversation";
import { syntheticMic, withReader } from "./reader-session";

const idea = "pride-and-prejudice-v1-1";
const question = "What do neighboring families treat the new tenant as?";
const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
async function conversation(
	page: Page,
	baseURL: string | undefined,
	check: (
		say: (role: string, content: string) => void,
		socket: WebSocketRoute,
		submitted: string[],
	) => Promise<void>,
) {
	await syntheticMic(page);
	await page.clock.install();
	await page.route("**/v1/reading/features", (route) =>
		route.fulfill({
			json: { conversation: true, speech: true, dictate: true },
		}),
	);
	const submitted: string[] = [];
	page.on("request", (r) => {
		if (r.url().endsWith("/v1/recall")) submitted.push(r.postData() ?? "");
	});
	await withReader(page, baseURL, async (owner) => {
		let socket: WebSocketRoute | undefined;
		let started: object | undefined;
		let blocks = 0;
		await page.routeWebSocket("wss://call.sarvam.ai/reader", (ws) => {
			socket = ws;
			ws.onMessage((message) => {
				const data = JSON.parse(message.toString());
				if (data.type === "client.action.interaction_start") started = data;
				if (
					data.type === "client.media.audio_chunk" &&
					data.sample_rate === 16000 &&
					Buffer.from(data.audio_base64, "base64").byteLength === 1280
				)
					blocks++;
			});
		});
		await page.route("**/v1/recall/conversation", (route) => {
			expect(route.request().headers()["x-reader"]).toBe(owner);
			expect(route.request().postDataJSON()).toEqual({ idea, language: "en" });
			return route.fulfill({
				json: {
					url: "wss://call.sarvam.ai/reader",
					question,
					followUp: followUp.en,
					language: "en",
				},
			});
		});
		await page.goto("/read/" + idea);
		await expect(page.locator('[data-volume="0"]')).toBeInViewport();
		await page.clock.runFor(9600);
		await page.goto("/stats");
		await expect(page.locator(".this-week")).toContainText(
			"1 of the last 7 days",
		);
		await page.clock.fastForward(32000);
		await page.getByRole("button", { name: /Recall.*Pride/ }).click();
		await button(page, "Talk it through").click();
		await expect(button(page, "Start voice call")).toBeVisible();
		expect(
			await page.evaluate(() => sessionStorage.getItem("started")),
		).toBeNull();
		await button(page, "Start voice call").click();
		await expect(page.getByText(/Call in progress/)).toBeVisible();
		await expect.poll(() => blocks).toBeGreaterThan(0);
		expect(started).toMatchObject({
			initial_bot_message: question,
			initial_language_name: "English",
			agent_variables: { question, follow_up: followUp.en },
		});
		expect(JSON.stringify(started)).not.toContain(owner);
		const say = (role: string, content: string) =>
			socket!.send(
				JSON.stringify({ type: "server.event.transcription", role, content }),
			);
		await check(say, socket!, submitted);
		await expect
			.poll(() => page.evaluate(() => sessionStorage.getItem("released")))
			.toBe("ended");
	});
}

test("an agent can ask only the reviewed question and one follow-up, leaving an editable draft", async ({
	page,
	baseURL,
}) => {
	await conversation(page, baseURL, async (say, _socket, submitted) => {
		say("bot", question);
		say("user", "A husband.");
		say("user", "A husband.");
		say("bot", followUp.en);
		await expect(page.locator(".talk-prompt")).toHaveText(followUp.en);
		say("user", "For a daughter.");
		await expect(page.getByText(/Call ended/)).toBeVisible();
		await expect(page.getByLabel("Your words")).toHaveValue(
			"A husband. For a daughter.",
		);
		await button(page, "Use draft").click();
		await expect(page.getByLabel("Your answer")).toBeEditable();
		await expect(button(page, "Submit")).toBeEnabled();
		expect(submitted).toHaveLength(0);
	});
});

test("a hint ends the call, keeps only the reader's words and creates no independent attempt", async ({
	page,
	baseURL,
}) => {
	await conversation(page, baseURL, async (say, _socket, submitted) => {
		say("bot", question);
		say("user", "He has moved in.");
		say("bot", "Think about their daughters.");
		await expect(page.getByText(/This won’t count/)).toBeVisible();
		await expect(page.getByLabel("Your words")).toHaveValue("He has moved in.");
		await button(page, "Use draft").click();
		await button(page, "Review answer").click();
		await expect(
			page.getByText("Practice · No attempt recorded."),
		).toBeVisible();
		expect(submitted).toHaveLength(0);
		await button(page, "Close review").click();
		await expect(
			page.getByRole("button", { name: /Recall.*Pride/ }),
		).toBeVisible();
	});
});

test("unattributed audio followed by a disconnect remains practice, including on skip", async ({
	page,
	baseURL,
}) => {
	await conversation(page, baseURL, async (say, socket, submitted) => {
		say("bot", question);
		const chunk = JSON.stringify({
			type: "server.media.audio_chunk",
			audio_base64: "AAAAAA==",
			sample_rate: 16000,
			status: "completed",
		});
		socket.send(chunk);
		say("user", "A visitor.");
		await expect(page.getByLabel("Your words")).toHaveValue("A visitor.");
		socket.send(chunk);
		await socket.close();
		await expect(page.getByText(/This won’t count/)).toBeVisible();
		await button(page, "Close conversation").click();
		await button(page, "End practice").click();
		await expect(
			page.getByText("Practice · No attempt recorded."),
		).toBeVisible();
		expect(submitted).toHaveLength(0);
		await button(page, "Close review").click();
		await expect(
			page.getByRole("button", { name: /Recall.*Pride/ }),
		).toBeVisible();
	});
});

test("a call ends within one minute without submitting anything", async ({
	page,
	baseURL,
}) => {
	await conversation(page, baseURL, async (_say, _socket, submitted) => {
		await page.clock.fastForward(60000);
		await expect(page.getByText(/one-minute conversation/)).toBeVisible();
		expect(submitted).toHaveLength(0);
		await expect(page.getByLabel("Your words")).toBeEditable();
	});
});

test("leaving Stats closes the call and releases the microphone", async ({
	page,
	baseURL,
}) => {
	await conversation(page, baseURL, async (_say, _socket, submitted) => {
		await page.goto("/library");
		await expect(page.locator(".talk-panel")).toHaveCount(0);
		expect(submitted).toHaveLength(0);
	});
});
