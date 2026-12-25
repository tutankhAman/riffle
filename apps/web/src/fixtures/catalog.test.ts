import { expect, test } from "bun:test";
import { createCatalog } from "./catalog";

test("saved stories are session scoped and resettable", () => {
	const guest = createCatalog();
	const returning = createCatalog("returning");
	const story = returning.library().at(0);
	if (!story) throw new Error("Missing returning reader story");
	expect(guest.library()).toEqual([]);
	guest.save(story, true);
	guest.save(story, true);
	expect(guest.library()).toEqual([story]);
	guest.reset();
	expect(guest.library()).toEqual([]);
	expect(returning.library()).toEqual([story]);
});
test("last feed page still resolves deep links and marks excerpts", () => {
	const catalog = createCatalog("last");
	expect(catalog.feed()).toHaveLength(1);
	expect(catalog.feed()[0]?.access).toBe("excerpt");
	expect(catalog.book("crow")?.passage).toHaveProperty("hi");
	expect(catalog.book("missing")).toBeUndefined();
});
test("preferences follow the book while saves follow individual ideas", () => {
	const catalog = createCatalog();
	const capone = catalog.book("capone");
	const david = catalog.book("david");
	if (!capone || !david) throw new Error("Missing editorial samples");
	catalog.like(capone, true);
	catalog.save(david, true);
	expect(catalog.liked()).toEqual([david.bookId]);
	expect(catalog.library()).toEqual([david]);
	catalog.like(david, false);
	expect(catalog.liked()).toEqual([]);
	expect(catalog.library()).toEqual([david]);
	catalog.reset();
	expect(catalog.library()).toEqual([]);
});
test("every quote is a verbatim paragraph and the sample feed has unique IDs", () => {
	const feed = createCatalog().feed();
	expect(new Set(feed.map((item) => item.id)).size).toBe(feed.length);
	expect(new Set(feed.map((item) => item.format)).size).toBe(3);
	for (const story of feed)
		if (story.format === "Quote")
			expect(story.passage.en).toContain(story.hook);
});
