import { expect, test } from "bun:test";
import { empty } from "./library";
import { makePrepared, allStories } from "./fixtures/catalog";
import {
	allowsEvent,
	allowsGuest,
	syncCatalog,
	eventInput,
	applyEvent,
	eventSchema,
	mergeGuest,
	guestSchema,
	type Snapshot,
} from "./sync";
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

test("a prepared edition can replay against its own catalog without leaking into others", () => {
	const story = prepared();
	const visible = syncCatalog([story]);
	const hidden = syncCatalog([]);
	const position = eventInput.parse({
		...meta,
		idea: story.id,
		edition: story.editionId,
		kind: "position",
		paragraph: 1,
	});
	expect(allowsEvent(position, visible)).toBe(true);
	expect(allowsEvent(position, hidden)).toBe(false);
	expect(
		allowsEvent(eventInput.parse({ ...position, edition: "book-v1" }), visible),
	).toBe(false);
	expect(
		allowsEvent(eventInput.parse({ ...position, paragraph: 2 }), visible),
	).toBe(false);
	const next = applyEvent({ ...state, data: empty() }, position, visible);
	expect(next.positions.book?.id).toBe(story.id);
	expect(applyEvent(state, position, hidden)).toBe(state);
	expect(allowsGuest(next, visible)).toBe(true);
	expect(allowsGuest(next, hidden)).toBe(false);
});

test("prepared guest merges reject mismatched books and non-canonical paragraph keys", () => {
	const story = prepared();
	const catalog = syncCatalog([story]);
	const event = eventInput.parse({
		...meta,
		idea: story.id,
		edition: story.editionId,
		kind: "exposure",
		blocks: [0],
		context: true,
		ms: 500,
		day: "2026-12-26",
	});
	expect(allowsEvent(event, catalog)).toBe(true);
	expect(
		allowsEvent(eventInput.parse({ ...event, blocks: [1] }), catalog),
	).toBe(false);
	const seen = applyEvent({ ...state, data: empty() }, event, catalog);
	expect(seen.data.history.book?.seen).toEqual([story.id + ":1"]);
	expect(allowsGuest(seen, catalog)).toBe(true);
	const entry = seen.data.history.book!;
	for (const key of [
		"other:1",
		story.id + ":01",
		story.id + ":2",
		story.id + ":1:1",
	]) {
		const history = { book: { ...entry, seen: [key] } };
		expect(
			allowsGuest({ ...seen, data: { ...seen.data, history } }, catalog),
		).toBe(false);
	}
	expect(
		allowsGuest(
			{ ...seen, data: { ...seen.data, history: { wrong: entry } } },
			catalog,
		),
	).toBe(false);
});
function prepared() {
	return makePrepared({
		id: "book-v2-card",
		bookId: "book",
		title: "Book",
		author: "Riffle",
		genre: "fiction",
		cover: "/cover.svg",
		access: "complete",
		chapter: "Start",
		number: 1,
		editionId: "book-v2",
		blockCount: 1,
		bookSize: 2,
		weight: 15,
		totalWeight: 30,
	});
}

test("a pending event survives removal from the local directory and can replay when the edition returns", () => {
	const story = prepared();
	const event = eventInput.parse({
		...meta,
		idea: story.id,
		edition: story.editionId,
		kind: "mode",
	});
	expect(eventSchema.safeParse(event).success).toBe(false);
	const saved = JSON.stringify(event);
	allStories.push(story);
	try {
		const restored = eventInput.parse(JSON.parse(saved));
		expect(eventSchema.safeParse(restored).success).toBe(true);
		expect(applyEvent(state, restored).modes.book?.id).toBe(story.id);
	} finally {
		allStories.pop();
	}
	expect(eventInput.safeParse(JSON.parse(saved)).success).toBe(true);
	expect(eventSchema.safeParse(event).success).toBe(false);
});

test("catalog identifiers reject invalid storage characters before DB lookup", () => {
	for (const idea of ["bell\u0000", "/bell", "bell:2"])
		expect(eventInput.safeParse({ ...meta, idea, kind: "visit" }).success).toBe(
			false,
		);
});

test("listen and complete events dedupe by idea across reordered sync and guest merge", () => {
	for (const [kind, key] of [
		["listen", "listened"],
		["complete", "previews"],
	] as const) {
		const event = eventSchema.parse({ ...meta, kind, at: 200 });
		const current = applyEvent(state, event);
		const early = applyEvent(current, {
			...event,
			at: 100,
			id: crypto.randomUUID(),
		});
		expect(early.data.history.ledger?.[key]).toEqual({ bell: 100 });
		expect(early.data.history.ledger?.at).toBe(200);
		expect(current.data.history.ledger?.[key]).toEqual({ bell: 200 });
		const guest = applyEvent(
			early,
			eventSchema.parse({ ...meta, kind, idea: "mirror", at: 300 }),
		);
		for (const [a, b] of [
			[current, guest],
			[guest, current],
		] as const) {
			const merged = mergeGuest(a, b, "account");
			expect(merged.data.history.ledger?.[key]).toEqual({
				bell: 100,
				mirror: 300,
			});
			expect(merged.data.history.ledger?.at).toBe(300);
			expect(merged.data.history.ledger?.finished).toEqual({});
		}
	}
});

test("private engagement validates timestamps and prohibits foreign references or payloads", () => {
	for (const [kind, key] of [
		["visit", "visits"],
		["listen", "listened"],
		["complete", "previews"],
	] as const) {
		const event = eventSchema.parse({ ...meta, kind });
		expect(eventInput.safeParse({ ...event, audio: "unwanted" }).success).toBe(
			false,
		);
		expect(
			eventSchema.safeParse({ ...event, edition: "power-v1" }).success,
		).toBe(false);
		const guest = applyEvent(state, event);
		expect(guestSchema.safeParse(guest).success).toBe(true);
		for (const value of [
			{ tide: 100 },
			{ bell: -1 },
			{ bell: Date.now() + 120000 },
			{ bell: "text" },
		]) {
			const forged = structuredClone(guest);
			Object.assign(forged.data.history.ledger!, { [key]: value });
			expect(guestSchema.safeParse(forged).success).toBe(false);
		}
	}
});

test("sync accepts a scheduled review once and rejects delayed replays", () => {
	const blocks = allStories
		.find((s) => s.id === meta.idea)
		?.passage.en.map((_, i) => i);
	const read = applyEvent(
		state,
		eventSchema.parse({
			...meta,
			kind: "exposure",
			context: true,
			blocks,
			ms: 1000,
			day: "2026-12-25",
		}),
	);
	const review = (delay: number) =>
		eventSchema.parse({
			...meta,
			kind: "recall",
			at: meta.at + delay,
			attempt: { outcome: "success", delay },
		});
	const once = applyEvent(read, review(30000));
	expect(once).not.toBe(read);
	expect(applyEvent(once, review(60000))).toBe(once);
	const again = applyEvent(once, review(7 * 86400000 + 30000));
	expect(again).not.toBe(once);
	expect(applyEvent(again, review(30000))).toBe(again);
});

test("reading and narration share a reflow-independent place across sync and guest merge", () => {
	const story = prepared();
	const catalog = syncCatalog([story]);
	const exposure = {
		...meta,
		idea: story.id,
		edition: story.editionId,
		kind: "exposure",
		context: false,
		ms: 800,
		blocks: [],
		day: "2026-12-25",
		volume: { position: 14, offset: 53, read: [] },
	};
	const event = eventInput.parse(exposure);
	expect(allowsEvent(event, catalog)).toBe(true);
	const saved = applyEvent(state, event, catalog);
	expect(saved.data.history.book?.volume).toMatchObject({
		position: 14,
		offset: 53,
	});
	expect(saved.data.history.book?.finished).toEqual({});
	expect(
		allowsEvent(eventInput.parse({ ...exposure, context: true }), catalog),
	).toBe(false);
	const delayed = eventInput.parse({
		...exposure,
		at: meta.at - 500,
		context: true,
		volume: { position: 2, offset: 1, read: [[2, 15]] },
	});
	const synced = applyEvent(saved, delayed, catalog);
	expect(synced.data.history.book?.volume).toMatchObject({
		position: 14,
		offset: 53,
		weights: { "2": 15 },
	});
	expect(synced.data.history.book?.finished[story.id]).toBe(meta.at - 500);
	expect(synced.data.history.book?.seen).toEqual([]);
	const legacy = applyEvent(
		synced,
		eventInput.parse({
			...exposure,
			at: meta.at + 100,
			volume: { position: 21, read: [] },
		}),
		catalog,
	);
	expect(legacy.data.history.book?.volume).toMatchObject({
		position: 21,
		offset: 0,
	});
	expect(
		mergeGuest(legacy, synced, "guest").data.history.book?.volume,
	).toMatchObject({ position: 14, offset: 53 });
	for (const offset of [-1, 1.5, 200000])
		expect(
			eventInput.safeParse({
				...exposure,
				volume: { ...exposure.volume, offset },
			}).success,
		).toBe(false);
});

test("visited ideas retain the newest timestamp across replay and account import", () => {
	const visit = (at: number, idea = "bell") =>
		eventSchema.parse({
			...meta,
			id: crypto.randomUUID(),
			kind: "visit",
			at,
			idea,
		});
	const account = applyEvent(applyEvent(state, visit(200)), visit(100));
	const guest = applyEvent(applyEvent(state, visit(50)), visit(300, "mirror"));
	for (const order of [
		[account, guest],
		[guest, account],
	] as const) {
		const merged = mergeGuest(order[0], order[1], "account");
		expect(merged.data.history.ledger?.visits).toEqual({
			bell: 200,
			mirror: 300,
		});
	}
});

test("walkthrough progress survives offline preferences from another device", () => {
	const event = (walkthrough?: string[]) =>
		eventSchema.parse({
			id: crypto.randomUUID(),
			visit: meta.visit,
			version: 1,
			at: meta.at,
			kind: "taste",
			taste: { ...state.data.taste, walkthrough },
		});
	const phone = applyEvent(state, event(["browse", "open"]));
	const desktop = applyEvent(phone, event(["browse", "turn"]));
	expect(applyEvent(desktop, event()).data.taste.walkthrough).toEqual([
		"browse",
		"open",
		"turn",
	]);
});

test("account tour completion survives stale settings and guest merges", () => {
	const preferences = (accountTour?: number) =>
		eventSchema.parse({
			id: crypto.randomUUID(),
			visit: meta.visit,
			version: 1,
			at: meta.at,
			kind: "taste",
			taste: { ...state.data.taste, accountTour },
		});
	const started = applyEvent(state, preferences(2));
	const finished = applyEvent(started, preferences(5));
	expect(applyEvent(finished, preferences(1)).data.taste.accountTour).toBe(5);
	expect(applyEvent(finished, preferences()).data.taste.accountTour).toBe(5);
	expect(
		mergeGuest({ ...finished, revision: 2 }, state, "guest").data.taste
			.accountTour,
	).toBe(5);
	const discover = applyEvent(started, preferences(6));
	const complete = applyEvent(discover, preferences(7));
	expect(applyEvent(complete, preferences(4)).data.taste.accountTour).toBe(7);
	expect(() => preferences(8)).toThrow();
});
