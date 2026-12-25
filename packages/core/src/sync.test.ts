import { expect, test } from "bun:test";
import { empty } from "./library";
import { applyEvent, eventSchema, mergeGuest, type Snapshot } from "./sync";
const state: Snapshot = {
	epoch: 0,
	revision: 0,
	data: empty(),
	positions: {},
	modes: {},
};
const meta = {
	id: crypto.randomUUID(),
	visit: crypto.randomUUID(),
	version: 1,
	at: Date.now(),
	idea: "bell",
	edition: "ledger-v1",
};
test("invalid edition and out-of-bounds anchors fail closed", () => {
	const value = { ...meta, kind: "position", paragraph: 2 };
	expect(eventSchema.safeParse(value).success).toBe(true);
	for (const change of [
		{ edition: "power-v1" },
		{ paragraph: 90 },
		{ userId: "foreign" },
	])
		expect(eventSchema.safeParse({ ...value, ...change }).success).toBe(false);
});
test("applying older activity cannot move the current source anchor", () => {
	const event = eventSchema.parse({ ...meta, kind: "position", paragraph: 3 });
	const next = applyEvent(state, event);
	expect(
		applyEvent(
			next,
			eventSchema.parse({
				...meta,
				at: meta.at - 1,
				kind: "position",
				paragraph: 2,
			}),
		).positions.ledger?.paragraph,
	).toBe(3);
});
test("merge unions explicit signals and preserves separate locations", () => {
	const guest = applyEvent(
		state,
		eventSchema.parse({ ...meta, kind: "position", paragraph: 3 }),
	);
	guest.data.saved = ["bell"];
	const remote = applyEvent(
		state,
		eventSchema.parse({ ...meta, kind: "position", paragraph: 2 }),
	);
	remote.data.likes = ["ledger"];
	const next = mergeGuest(remote, guest, "account");
	expect(next.positions.ledger?.paragraph).toBe(2);
	expect(next.data.saved).toEqual(["bell"]);
	expect(next.data.likes).toEqual(["ledger"]);
	expect(mergeGuest(next, guest, "guest").positions.ledger?.paragraph).toBe(3);
});
