import { expect, test } from "@playwright/test";

test("the reader pushes the feed aside and restores the same card on Back", async ({
	page,
}) => {
	await page.addInitScript(() =>
		localStorage.setItem("riffle:mute-hooks", "true"),
	);
	await page.goto("/");
	const link = page.locator('[data-active="true"] a.primary');
	const href = await link.getAttribute("href");
	const pushes: string[] = [];
	await page.exposeFunction("recordPush", (entry: string) =>
		pushes.push(entry),
	);
	await page.evaluate(() => {
		document.addEventListener("animationstart", (event) => {
			if (event.animationName === "reader-push") {
				const record = (
					window as typeof window & { recordPush: (entry: string) => void }
				).recordPush;
				record(
					document.documentElement.dataset.readerPush + event.pseudoElement,
				);
			}
		});
	});
	await link.click();
	await expect(page.locator(".volume-text")).toBeVisible();
	await expect
		.poll(() => pushes)
		.toEqual(
			expect.arrayContaining([
				"open::view-transition-old(root)",
				"open::view-transition-new(root)",
			]),
		);
	await page.goBack();
	await expect(link).toHaveAttribute("href", href!);
	await expect
		.poll(() => pushes)
		.toEqual(
			expect.arrayContaining([
				"back::view-transition-old(root)",
				"back::view-transition-new(root)",
			]),
		);
	await expect(page.locator(".volume")).toHaveCount(0);
});

test("loading messages change on reopening, and leaving cancels the pending reader", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.addInitScript(() =>
		localStorage.setItem("riffle:mute-hooks", "true"),
	);
	const gate = Promise.withResolvers<void>();
	let requests = 0;
	await page.route("**/v1/editions/**/text*", async (route) => {
		requests++;
		await gate.promise;
		await route.abort();
	});
	try {
		await page.goto("/");
		const link = page.locator('[data-active="true"] a.primary');
		await expect(link).toBeVisible();
		expect(requests).toBe(0);
		const messages = new Set<string>();
		const loader = page.getByRole("status", { name: "Opening book" });
		for (let attempt = 0; attempt < 2; attempt++) {
			await link.click();
			await expect(loader).toBeVisible();
			await expect.poll(() => requests).toBe(attempt + 1);
			messages.add(await loader.innerText());
			expect(
				await loader.evaluate(
					(el) => el.getAnimations({ subtree: true }).length,
				),
			).toBe(0);
			await page.goBack();
			await expect(loader).toHaveCount(0);
			await expect(link).toBeVisible();
		}
		expect(messages.size).toBe(2);
	} finally {
		gate.resolve();
	}
});
