import { test, expect } from "bun:test";
import { createCatalog } from "@riffle/core/catalog";
import { parseRoute } from "./navigation";
const catalog = createCatalog();
test("only discovery defaults to the first story", () => {
	for (const path of [
		"/read",
		"/book",
		"/read/invalid",
		"/book/crow/extra",
		"/library/extra",
		"#other",
	])
		expect(parseRoute(path, catalog.feed(), catalog.book)).toEqual({
			kind: "missing",
		});
	expect(parseRoute("/", catalog.feed(), catalog.book)).toEqual({
		kind: "discover",
		story: expect.objectContaining({ id: "crow" }),
	});
});

test("source links reject unavailable editions, overflow and malformed paragraph IDs", () => {
	for (const path of [
		"/source/capone/1",
		"/source/crow/1",
		"/source/bell/0",
		"/source/bell/6",
		"/source/bell/1.2",
		"/source/bell/3/more",
		"/discover/mirror",
	])
		expect(parseRoute(path, catalog.feed(), catalog.book).kind).toBe("missing");
	expect(
		parseRoute("/source/mirror/3", catalog.feed(), catalog.book),
	).toMatchObject({ kind: "source", paragraph: 3 });
});

test("path queries do not change the selected story or page", () => {
	const route = (path: string) =>
		parseRoute(path, catalog.feed(), catalog.book);
	expect(route("/?source=share").kind).toBe("discover");
	expect(route("/source/mirror/3?visit=2")).toMatchObject({
		kind: "source",
		paragraph: 3,
	});
	expect(route("/stats?utm_source=test").kind).toBe("stats");
	expect(route("//library").kind).toBe("missing");
});

test("friend links preserve their destination and reject malformed paths", () => {
	const route = (path: string) =>
		parseRoute(path, catalog.feed(), catalog.book);
	for (const section of [
		"people",
		"leaderboard",
		"invite",
		"achievements",
	] as const)
		expect(route("/friends/" + section)).toEqual({ kind: "friends", section });
	expect(route("/friends")).toEqual({ kind: "friends", section: "overview" });
	expect(route("/friends/join/sam")).toEqual({
		kind: "friends",
		section: "join",
	});
	for (const section of ["reader", "streak"] as const)
		expect(route("/friends/" + section + "/mira?from=stats")).toEqual({
			kind: "friends",
			section,
			id: "mira",
		});
	for (const part of [
		"reader",
		"streak",
		"join",
		"join/nobody",
		"streak//",
		"people/lee",
		"reader/mira/extra",
		"reader/a%2Fb",
		"reader/..",
		"reader/__proto__",
		"bogus",
	])
		expect(route("/friends/" + part).kind).toBe("missing");
});

test("Friends recognizes public reader IDs and rejects malformed invite paths", () => {
	const token = "8c331cf4-bca6-4c3b-9bc1-21d7c0869353";
	for (const section of ["reader", "streak", "join"] as const) {
		const route = parseRoute(
			"/friends/" + section + "/" + token,
			catalog.feed(),
			catalog.book,
		);
		if (section === "join") expect(route.kind).toBe("missing");
		else expect(route).toEqual({ kind: "friends", section, id: token });
		for (const bad of [
			"../login",
			token + "/reader",
			token + "%2Fmore",
			"__proto__",
		])
			expect(
				parseRoute(
					"/friends/" + section + "/" + bad,
					catalog.feed(),
					catalog.book,
				).kind,
			).toBe("missing");
	}
});
