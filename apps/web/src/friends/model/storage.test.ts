import { test, expect } from "bun:test";
import { apply } from "./journal";
import { initial } from "./sample";
import { restore } from "./storage";

test("journal reload keeps choices without loading book history or account fields", () => {
	const joined = apply(initial, { type: "join", id: "sam" });
	const journal = apply(joined, {
		type: "share",
		field: "books",
		enabled: true,
	});
	expect(
		restore(JSON.stringify({ ...journal, email: "sample", days: [90] })),
	).toEqual(journal);
	expect(restore(null)).toEqual(initial);
});
test("broken saves cannot add strangers, grant access to blocked readers or create impossible goals", () => {
	for (const delta of [
		{ friends: ["you"] },
		{ incoming: ["stranger"] },
		{ incoming: ["sam"] },
		{ incoming: ["mira"] },
		{ blocked: ["mira"] },
		{ outgoing: ["lina", "lina"] },
		{ cheered: ["sam"] },
		{ reminded: ["eli"] },
		{ referred: ["mira"] },
		{ goals: { eli: 7 } },
		{ goals: { mira: 8 } },
		{ sharing: { ...initial.sharing, time: "yes" } },
	]) {
		expect(restore(JSON.stringify({ ...initial, ...delta }))).toBeUndefined();
	}
	expect(restore("{")).toBeUndefined();
});

test("the reading log persists and older previews start with zero minutes", () => {
	const previous = apply(initial, { type: "request", id: "eli" });
	expect(
		restore(JSON.stringify({ ...previous, todayMinutes: undefined })),
	).toEqual({ ...previous, todayMinutes: 0 });
	const logged = apply(previous, { type: "log", minutes: 15 });
	expect(restore(JSON.stringify(logged))?.todayMinutes).toBe(15);
	for (const todayMinutes of [-1, 0.5, 1441, "15"])
		expect(
			restore(JSON.stringify({ ...logged, todayMinutes })),
		).toBeUndefined();
});

test("restore credits older saves, retains past achievements and rejects unknown stamps", () => {
	const joined = apply(initial, { type: "join", id: "sam" });
	const cheered = apply(joined, { type: "cheer", id: "mira" });
	const logged = apply(cheered, { type: "log", minutes: 15 });
	const previous = JSON.stringify({ ...logged, earned: undefined });
	expect(restore(previous)?.earned).toEqual([
		"dawn",
		"stack",
		"sprout",
		"cheer",
		"letter",
		"cup",
	]);
	const past = JSON.stringify({ ...initial, earned: logged.earned });
	expect(restore(past)?.earned).toEqual(logged.earned);
	expect(
		restore(JSON.stringify({ ...initial, earned: ["unknown"] })),
	).toBeUndefined();
});
