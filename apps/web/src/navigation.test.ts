import { test, expect } from "bun:test";
import { createCatalog } from "@riffle/core/catalog";
import { parseRoute } from "./navigation";
const catalog = createCatalog();
test("only discovery defaults to the first story", () => {
	for (const hash of [
		"#/read",
		"#/book",
		"#/read/invalid",
		"#/book/crow/extra",
		"#/library/extra",
		"#other",
	])
		expect(parseRoute(hash, catalog.feed(), catalog.book)).toEqual({
			kind: "missing",
		});
	expect(parseRoute("", catalog.feed(), catalog.book)).toEqual({
		kind: "discover",
		story: expect.objectContaining({ id: "crow" }),
	});
});

test("source links reject unavailable editions, overflow and malformed paragraph IDs", () => {
	for (const hash of [
		"#/source/capone/1",
		"#/source/crow/1",
		"#/source/bell/0",
		"#/source/bell/6",
		"#/source/bell/1.2",
		"#/source/bell/3/more",
		"#/discover/mirror",
	])
		expect(parseRoute(hash, catalog.feed(), catalog.book).kind).toBe("missing");
	expect(
		parseRoute("#/source/mirror/3", catalog.feed(), catalog.book),
	).toMatchObject({ kind: "source", paragraph: 3 });
});
