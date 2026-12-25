import { test, expect } from "bun:test";
import { bookOrder, createCatalog } from "@riffle/core/catalog";
import { validPosition } from "./positions";
test("resume stays in the chosen edition and the quote matches its anchor", () => {
	const catalog = createCatalog();
	const story = catalog.book("bell");
	const power = catalog.book("capone");
	if (!story || !power) throw new Error("Missing fixtures");
	expect(bookOrder(power).map((item) => item.id)).toEqual([
		"party",
		"david",
		"capone",
	]);
	expect(bookOrder(story).map((item) => item.id)).toEqual([
		"bell",
		"mirror",
		"window",
	]);
	for (const item of bookOrder(story)) {
		if (item.format !== "Quote") throw new Error("Expected a source quote");
		expect(item.passage.en[item.quoteIndex]).toBe(item.hook);
	}
	expect(validPosition(story, { id: "window", paragraph: 3 })).toBe(true);
	expect(validPosition(story, { id: "capone", paragraph: 1 })).toBe(false);
	expect(validPosition(story, { id: "window", paragraph: 5 })).toBe(false);
});
