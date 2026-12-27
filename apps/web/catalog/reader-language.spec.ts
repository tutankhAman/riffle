import { withReader } from "./reader-session";
import { pickLanguage } from "./pick-language";
import { expect, test } from "@playwright/test";

test("the toolbar and Aa switch the page and audiobook together", async ({
	page,
}) => {
	const gate = Promise.withResolvers<void>();
	await page.route("**/v1/audio/**/hi?part=translation**", async (route) => {
		await gate.promise;
		await route.fulfill({ json: { text: "यह हिन्दी का पाठ है। ".repeat(8) } });
	});
	await page.goto("/#/volume/meditations-v1-1/0");
	const toolbar = page.locator(".volume-bar > .language-trigger");
	const first = page.locator(".volume-text p:visible").first();
	await expect(first).toBeVisible();
	const phone = page.viewportSize()!.width <= 600;
	await expect(toolbar).toHaveCount(phone ? 0 : 1);
	await pickLanguage(page, "hi");
	try {
		await expect(
			page
				.getByRole("group", { name: "AI audiobook in Hindi" })
				.getByRole("button", { name: /Listen from here|Start listening/ }),
		).toBeVisible();
		await expect(page.getByText("Translating to Hindi…")).toBeVisible({
			timeout: 2000,
		});
	} finally {
		gate.resolve();
	}
	await expect(first).toHaveAttribute("lang", "hi");
	await expect(first).toContainText("हिन्दी");
	const audioRequests: string[] = [];
	await page.route("**/v1/audio/**?part=book**", (route) => {
		audioRequests.push(new URL(route.request().url()).pathname);
		return route.abort();
	});
	await page
		.getByRole("button", { name: /Listen from here|Start listening/ })
		.click();
	await expect
		.poll(() => audioRequests[0])
		.toBe("/v1/audio/meditations-v1-1/hi");
	await page.locator(".aa-trigger").click();
	const panel = page.getByRole("dialog", { name: "Reading preferences" });
	const language = panel.getByRole("button", { name: "Read and listen in" });
	await expect(language).toHaveText("Hindi");
	await pickLanguage(page, "en");
	await expect(panel).toBeHidden();
	if (!phone) await expect(toolbar).toHaveText("English");
	await expect(first).not.toContainText("हिन्दी");
	await expect(
		page
			.getByRole("group", { name: "AI audiobook in English" })
			.getByRole("button", { name: /Listen from here|Start listening/ }),
	).toBeVisible();
});

test("desktop language menu stays under its toolbar button on resize", async ({
	page,
}) => {
	test.skip(page.viewportSize()!.width <= 600, "Phones use Aa");
	await page.goto("/#/volume/meditations-v1-1/0");
	const button = page.locator(".volume-bar > .language-trigger");
	const menu = page.locator(".volume-bar > .language-menu");
	await button.click();
	await expect(menu).toBeVisible();
	for (const width of [1440, 930, 1250]) {
		await page.setViewportSize({ width, height: 590 });
		await expect
			.poll(async () => {
				const a = await button.boundingBox();
				const b = await menu.boundingBox();
				return (
					!!a &&
					!!b &&
					Math.abs(b.y - a.y - a.height - 6) < 1 &&
					b.x <= a.x + 1 &&
					b.x + b.width >= a.x + a.width - 1 &&
					b.x + b.width <= width - 11 &&
					b.y + b.height <= 579
				);
			})
			.toBe(true);
	}
	await page.keyboard.press("Escape");
	await expect(menu).toBeHidden();
	await expect(button).toBeFocused();
});

test("account language follows the reader into cards, audio and Pico", async ({
	page,
	baseURL,
}) => {
	await page.route("**/v1/audio/**", (r) =>
		r.fulfill({
			json: { text: "இது ஒரு சிறிய கதை. ".repeat(8), hook: "ஒரு சிறிய கதை" },
		}),
	);
	await page.route("**/v1/pico/features", (r) =>
		r.fulfill({ json: { text: true, voice: true } }),
	);
	await page.route("**/v1/pico", (r) =>
		r.fulfill({
			body: JSON.stringify({ answer: "இந்தக் கதை", sources: [] }) + "\n",
		}),
	);
	await withReader(page, baseURL, async () => {
		await page.goto("/#/preferences");
		await page.getByLabel("Discover language").selectOption("ta");
		await expect
			.poll(
				async () =>
					(await (await page.request.get("/v1/me/library")).json()).data.taste
						.narrationLocale,
			)
			.toBe("ta");
		await page.goto("/");
		await expect(
			page.locator('[data-active="true"] h1').first(),
		).toHaveAttribute("lang", "ta");
		await page.goto("/#/volume/meditations-v1-1/0");
		await expect(page.locator(".volume-text p").first()).toHaveAttribute(
			"lang",
			"ta",
		);
		await expect(
			page
				.getByRole("group", { name: "AI audiobook in Tamil" })
				.getByRole("button", { name: /Listen from here|Start listening/ }),
		).toBeVisible();
		const open = page.getByRole("button", { name: "Ask Pico", exact: true });
		await open.click();
		const lang = page.getByLabel("Pico language");
		await expect(lang).toHaveValue("ta");
		await expect(lang.locator("option")).toHaveCount(11);
		const request = page.waitForRequest("**/v1/pico");
		await page.locator(".pico-modes").getByText("Text").click();
		await page.locator(".pico-welcome button").first().click();
		expect((await request).postDataJSON().language).toBe("ta");
		await expect(page.locator(".pico-turn.bot")).toContainText("இந்தக் கதை");
		await page.getByLabel("Close Pico").click();
		await pickLanguage(page, "od");
		await open.click();
		await expect(lang).toHaveValue("od");
		await expect(page.locator(".pico-welcome")).toHaveAttribute("lang", "or");
	});
});
