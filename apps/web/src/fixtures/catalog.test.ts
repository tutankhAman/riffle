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
