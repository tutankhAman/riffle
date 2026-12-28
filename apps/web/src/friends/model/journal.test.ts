import { expect, test } from "bun:test";
import type { Action } from "../types";
import { initial } from "./sample";
import { apply } from "./journal";
import { ranking } from "./stats";

function after(...actions: Action[]) {
	return actions.reduce(apply, initial);
}

test("friend requests can only be accepted by the recipient", () => {
	const sent = after({ type: "request", id: "eli" });
	expect(sent.outgoing).toContain("eli");
	expect(apply(sent, { type: "accept", id: "eli" })).toEqual(sent);
	expect(apply(sent, { type: "cancel", id: "eli" })).toEqual(initial);
	expect(after({ type: "request", id: "arjun" })).toEqual(initial);
	const accepted = after(
		{ type: "accept", id: "arjun" },
		{ type: "accept", id: "arjun" },
		{ type: "decline", id: "zoe" },
	);
	expect(accepted.incoming).toEqual([]);
	expect(accepted.friends).toEqual([...initial.friends, "arjun"]);
	expect(ranking(accepted).some((row) => row.reader.id === "zoe")).toBe(false);
});

test("only the demo invite recipient can join and a repeated join cannot create extra referrals", () => {
	const joined = after(
		{ type: "request", id: "sam" },
		{ type: "join", id: "sam" },
		{ type: "join", id: "sam" },
	);
	expect(joined.referred).toEqual(["sam"]);
	expect(joined.outgoing).not.toContain("sam");
	expect(joined.friends).toEqual([...initial.friends, "sam"]);
	expect(apply(joined, { type: "remove", id: "sam" })).toEqual({
		...initial,
		earned: [...initial.earned, "letter"],
	});
	expect(after({ type: "join", id: "maya" })).toEqual(initial);
});

test("blocking clears all relationship state and unblocking requires a new request", () => {
	const blocked = after(
		{ type: "cheer", id: "noah" },
		{ type: "remind", id: "noah" },
		{ type: "block", id: "noah" },
		{ type: "block", id: "arjun" },
		{ type: "block", id: "lina" },
	);
	expect(blocked.goals).toEqual({ mira: 5 });
	expect(blocked.friends).not.toContain("noah");
	expect(blocked.outgoing).toEqual([]);
	expect(blocked.incoming).toEqual(["zoe"]);
	expect(blocked.blocked).toEqual(["noah", "arjun", "lina"]);
	expect(blocked.cheered).toEqual([]);
	expect(blocked.reminded).toEqual([]);
	expect(apply(blocked, { type: "request", id: "noah" })).toEqual(blocked);
	const unblocked = apply(blocked, { type: "unblock", id: "noah" });
	expect(unblocked.friends).not.toContain("noah");
	expect(apply(unblocked, { type: "request", id: "noah" }).outgoing).toContain(
		"noah",
	);
	expect(
		after({ type: "block", id: "sam" }, { type: "join", id: "sam" }).friends,
	).not.toContain("sam");
});

test("goals and cheers are for accepted friends, reminders are only for unread goals, once a day", () => {
	for (const id of ["you", "stranger", "sam", "lina", "arjun"]) {
		expect(
			after(
				{ type: "goal", id, days: 3 },
				{ type: "cheer", id },
				{ type: "remind", id },
			),
		).toEqual(initial);
	}
	for (const days of [-1, 1.5, 8, NaN])
		expect(after({ type: "goal", id: "mira", days })).toEqual(initial);
	expect(after({ type: "cheer", id: "mira" }).cheered).toEqual(["mira"]);
	expect(
		after({ type: "cheer", id: "mira" }, { type: "cheer", id: "mira" }),
	).toEqual({ ...initial, earned: [...initial.earned, "cheer"] });
	const noah = after(
		{ type: "remind", id: "mira" },
		{ type: "remind", id: "noah" },
		{ type: "remind", id: "noah" },
		{ type: "remind", id: "sara" },
	);
	expect(noah.reminded).toEqual(["noah"]);
	expect(apply(noah, { type: "goal", id: "mira", days: 0 }).goals).toEqual({
		noah: 5,
	});
	expect(
		after({ type: "goal", id: "sara", days: 7 }, { type: "remind", id: "sara" })
			.reminded,
	).toEqual(["sara"]);
});

test("the sharing setting controls ranking and resetting reloads the example", () => {
	const hidden = after({ type: "share", field: "leaderboard", enabled: false });
	expect(ranking(hidden).map((entry) => entry.reader.id)).not.toContain("you");
	expect(apply(hidden, { type: "reset" })).toEqual(initial);
});

test("a shared goal stamp survives a second goal, dismissal and blocking until reset", () => {
	expect(initial.earned).toEqual(["dawn", "stack", "sprout"]);
	const journal = after(
		{ type: "goal", id: "mira", days: 3 },
		{ type: "goal", id: "noah", days: 3 },
		{ type: "goal", id: "mira", days: 0 },
		{ type: "block", id: "noah" },
	);
	expect(journal.goals).toEqual({});
	expect(journal.earned).toEqual(["dawn", "stack", "sprout", "cup"]);
	expect(apply(journal, { type: "reset" })).toEqual(initial);
});
