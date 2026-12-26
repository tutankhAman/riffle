import { test, expect } from "@playwright/test";
if (process.env.RIFFLE_TEST_AUDIO === "true" && !process.env.CI) {
	test("listen through two real Alice segments, stop and reuse the opening", async ({
		page,
	}, info) => {
		const calls: string[] = [];
		await page.route("**/v1/audio/**", (route) => {
			const url = new URL(route.request().url());
			if (
				url.pathname !== "/v1/audio/alices-adventures-in-wonderland-v1-1/en" ||
				url.searchParams.get("part") !== "book" ||
				url.searchParams.get("block") !== "0"
			)
				return route.abort();
			calls.push(url.search);
			return route.continue();
		});
		page.on("response", (r) => {
			if (r.url().includes("/v1/audio"))
				console.log(
					r.status(),
					r.headers()["x-segment"],
					r.headers()["transfer-encoding"],
				);
		});
		await page.goto("/#/idea/alices-adventures-in-wonderland-v1-1");
		const audio = page.getByRole("group", { name: "AI audiobook in English" });
		const button = (name: string) =>
			audio.getByRole("button", { name, exact: true });
		await button("From beginning").click();
		await expect(button("Pause")).toBeVisible({ timeout: 20000 });
		await expect(audio.locator(".spoken-caption")).toContainText(
			"Alice was beginning",
		);
		await expect(audio.getByRole("status")).toContainText("Part 2", {
			timeout: 30000,
		});
		await expect(audio.locator(".spoken-caption")).not.toContainText(
			"Alice was beginning",
		);
		await button("Pause").click();
		await expect(button("Resume")).toBeVisible();
		await expect(audio.getByLabel("Seek audio segment")).toBeEnabled({
			timeout: 20000,
		});
		await audio.scrollIntoViewIfNeeded();
		await audio.screenshot({ path: info.outputPath("book.png") });
		await button("Stop audiobook").click();
		expect(calls).toHaveLength(2);
		await button("From beginning").click();
		await expect(button("Pause")).toBeVisible();
		await button("Stop audiobook").click();
		expect(calls[2]).toBe(calls[0]);
	});
}
