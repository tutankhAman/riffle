import { expect, test } from "bun:test";
import { friends } from "../model";
import { initial } from "../model/sample";
import { goalSummary } from "./goal";

test("a shared goal distinguishes a weekly target from the days left", () => {
	const group = friends(initial);
	const mira = group.find((r) => r.id === "mira");
	const noah = group.find((r) => r.id === "noah");
	if (!mira || !noah) throw Error("Missing sample readers");
	expect(goalSummary(mira, initial)).toBe("One more day together.");
	const logged = { ...initial, todayMinutes: 15 };
	expect(goalSummary(mira, logged)).toBe("You reached your goal this week!");
	expect(goalSummary(noah, logged)).toBe("One more day together.");
	const ambitious = { ...logged, goals: { mira: 7, noah: 7 } };
	expect(goalSummary(mira, ambitious)).toBe(
		"Up to 6 shared days possible this week.",
	);
	expect(goalSummary(noah, ambitious)).toBe(
		"Up to 6 shared days possible this week.",
	);
	expect(goalSummary(noah, { ...initial, goals: {} })).toBe(
		"4 days together this week",
	);
});
