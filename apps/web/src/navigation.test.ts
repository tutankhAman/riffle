import { test, expect } from "bun:test";
import { createCatalog } from "./fixtures/catalog";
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
