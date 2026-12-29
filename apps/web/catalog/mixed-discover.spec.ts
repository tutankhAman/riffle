import { expect, test } from "@playwright/test";
import { empty } from "@riffle/core/library";
import { nextStory } from "../e2e/navigation";

test("For you spaces a large import across slow, retried and rolling pages", async ({
	page,
}) => {
	const user = {
		id: crypto.randomUUID(),
		name: "Mira",
		email: "mira@example.com",
	};
	const data = empty();
	data.taste = {
		...data.taste,
		introduced: true,
		accountTour: 7,
		walkthrough: ["browse", "open", "save", "turn"],
	};
	const library = {
		userId: user.id,
		data,
		positions: {},
		modes: {},
		revision: 0,
		epoch: 0,
	};
	const book = crypto.randomUUID();
	const ideas = Array.from({ length: 45 }, (_, i) => ({
		topic: "In my book",
		hook: `Private ${i + 1}`,
	}));
	const cards = Array.from({ length: 165 }, (_, i) => ({
		id: `classic-${i + 1}`,
		hook: `Classic ${i + 1}`,
		hookHi: "",
		topic: "About this passage",
		reveal: "",
		prompt: "",
		answer: "",
	}));
	const directory = cards.map(({ id }) => ({
		edition: {
			editionId: `${id}-v1`,
			bookId: id,
			title: id,
			author: "Reader",
			genre: "fiction",
			cover: "",
			access: "excerpt",
			bookSize: 1,
			totalWeight: 1,
		},
		items: [{ id, chapter: "First", number: 1, blockCount: 1, weight: 1 }],
	}));
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.route("**/api/auth/get-session*", (route) =>
		route.fulfill({ json: { user } }),
	);
	await page.route("**/v1/**", (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path === "/v1/directory") return route.fulfill({ json: directory });
		if (path === "/v1/me/library") return route.fulfill({ json: library });
		if (path === "/v1/me/events")
			return route.fulfill({
				json: { ...library, accepted: [], duplicates: [], invalid: [] },
			});
		if (path === "/v1/me/imports/shelf")
			return route.fulfill({
				json: {
					enabled: true,
					items: [
						{
							id: book,
							title: "My book",
							format: "txt",
							stage: "ready",
							pages: 700,
							details: null,
							cardInfo: {
								count: ideas.length,
								target: ideas.length,
								status: "ready",
							},
						},
					],
				},
			});
		if (path === `/v1/me/imports/${book}/ideas`)
			return route.fulfill({ json: ideas });
		return route.fulfill({ status: 404 });
	});
	let release!: () => void;
	const slowPage = new Promise<void>((resolve) => {
		release = resolve;
	});
	const requests: number[] = [];
	await page.route("**/v1/feed", async (route) => {
		const start = Number(route.request().postDataJSON().cursor ?? 0);
		requests.push(start);
		if (start === 15) await slowPage;
		if (start === 30 && requests.length === 3) return route.abort();
		const end = start + 15;
		return route.fulfill({
			json: {
				cards: cards.slice(start, end),
				cursor: end < cards.length ? String(end) : null,
			},
		});
	});
	await page.goto("/discover");
	const active = page.locator(".slide[data-active=true] h1");
	await expect(
		page.getByRole("button", { name: "For you", exact: true }),
	).toHaveAttribute("aria-pressed", "true");
	await page.getByRole("button", { name: "My books", exact: true }).click();
	await expect(active).toHaveText("Private 1");
	await nextStory(page);
	await expect(active).toHaveText("Private 2");
	await nextStory(page, true);
	await expect(active).toHaveText("Private 1");
	await page.getByRole("button", { name: "For you", exact: true }).click();
	let personal = 0;
	for (let i = 1; i <= cards.length; i++) {
		if (i > 1) await nextStory(page);
		await expect(active).toHaveText(`Classic ${i}`);
		if (i % 4 === 1 && i < cards.length) {
			await nextStory(page);
			await expect(active).toHaveText(`Private ${++personal}`);
		}
		if (i === 15) {
			await expect(page.locator(".feed-status")).toHaveText("Loading…");
			await expect(page.getByLabel("Next story")).toBeDisabled();
			release();
			await expect(page.getByLabel("Next story")).toBeEnabled();
			await expect(active).toHaveText("Classic 15");
		}
		if (i === 30) {
			await page.getByRole("button", { name: "Retry feed" }).click();
			await expect(active).toHaveText("Classic 30");
		}
	}
	await expect(
		page.getByRole("button", { name: "Revisit cards" }),
	).toBeAttached();
	await expect(page.getByLabel("Next story")).toBeDisabled();
	expect(requests).toEqual([0, 15, 30, 30, 45, 60, 75, 90, 105, 120, 135, 150]);
	await page.getByRole("button", { name: "Revisit cards" }).click();
	await expect(active).toHaveText("Classic 1");
	await expect(page.locator(".slide .private-card h1")).toHaveText(
		"Private 42",
	);
	await nextStory(page);
	await expect(active).toHaveText("Private 42");
	expect(errors).toEqual([]);
});
