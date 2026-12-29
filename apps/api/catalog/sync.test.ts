import { expect, test } from "bun:test";
import { connect, tables } from "@riffle/db";
import { empty } from "@riffle/core/library";
import { eq } from "drizzle-orm";
import { lockReader, synchronize } from "../src/sync";

test("prepared activity, guest anchors and deletion use the published edition", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw new Error("Use an isolated _test database");
	const db = connect(url, 1);
	const owner = crypto.randomUUID();
	const book = "meditations";
	const edition = book + "-v1";
	const idea = edition + "-1";
	const at = Date.now();
	const base = { owner, epoch: 0, revision: 0 };
	const metadata = () => ({
		id: crypto.randomUUID(),
		visit: crypto.randomUUID(),
		version: 1,
		at,
	});
	const event = {
		...metadata(),
		idea,
		edition,
		kind: "exposure",
		blocks: [0],
		day: "2026-12-25",
		ms: 500,
		context: true,
	};
	const events = [
		event,
		{ ...metadata(), idea, edition, kind: "position", paragraph: 1 },
		{ ...metadata(), kind: "saved", key: idea, enabled: true },
		{ ...metadata(), kind: "likes", key: book, enabled: true },
		{ ...event, id: crypto.randomUUID(), edition: book + "-v2" },
		{ ...event, id: crypto.randomUUID(), blocks: [1] },
		{ ...event, id: crypto.randomUUID(), idea: "missing" },
	];
	const send = () =>
		synchronize(db, owner, { ...base, kind: "events", events });
	try {
		await db
			.insert(tables.user)
			.values({ id: owner, name: "Reader", email: owner + "@example.com" });
		const first = await send();
		if ("error" in first) throw Error(first.error);
		expect(first.invalid).toEqual([4, 5, 6]);
		expect(first.accepted).toHaveLength(4);
		expect(first.positions[book]?.id).toBe(idea);
		expect(first.data.history[book]?.seen).toEqual([idea + ":1"]);
		expect(first.data.history[book]?.completed).toBeNull();
		expect(first.data.history[book]?.days[event.day]).toBe(500);
		expect(first.data.saved).toContain(idea);
		expect(first.data.likes).toContain(book);
		expect(await send()).toMatchObject({ duplicates: first.accepted });
		const second = edition + "-2";
		const anchor = { id: second, paragraph: 1, at };
		const retired = "the-rain-yard";
		const old = { ...anchor, id: retired + "-v1-30" };
		const guest = {
			...base,
			data: {
				...empty(),
				saved: [second, old.id],
				likes: [retired],
				taste: { ...empty().taste, samples: [old.id] },
				history: {
					[retired]: {
						...first.data.history[book]!,
						last: old.id,
						seen: [old.id + ":1"],
						finished: { [old.id]: at },
					},
				},
			},
			positions: { [book]: anchor, [retired]: old },
			modes: { [book]: anchor, [retired]: old },
		};
		const merge = {
			...base,
			kind: "merge",
			revision: first.revision,
			id: crypto.randomUUID(),
			guest,
			choice: "guest",
		} as const;
		expect(
			await synchronize(db, owner, {
				...merge,
				guest: { ...guest, positions: { wrong: anchor } },
			}),
		).toEqual({ error: "invalid" });
		for (const invalid of [
			{ ...old, paragraph: 2 },
			{ ...old, id: retired + "-v1-31" },
			{ ...old, id: retired + "-v2-1" },
			anchor,
		]) {
			expect(
				await synchronize(db, owner, {
					...merge,
					guest: { ...guest, modes: { [retired]: invalid } },
				}),
			).toEqual({ error: "invalid" });
		}
		// A rejected coverage claim must leave the merge ID available for retry.
		const forged = {
			...first.data.history[book]!,
			volume: { edition, at, position: 0, weights: { "0": 95999 } },
		};
		expect(
			await synchronize(db, owner, {
				...merge,
				guest: {
					...guest,
					data: { ...guest.data, history: { [book]: forged } },
				},
			}),
		).toEqual({ error: "invalid" });
		const merged = await synchronize(db, owner, merge);
		if (!("error" in merged)) expect(merged.accepted).toEqual([merge.id]);
		if ("error" in merged) throw Error(merged.error);
		expect(merged.modes[book]).toEqual(anchor);
		expect(merged.positions[book]).toEqual(anchor);
		expect(merged.data.saved).toEqual([idea, second, old.id]);
		expect(merged.data.history[retired]).toEqual(guest.data.history[retired]);
		expect(merged.positions[retired]).toEqual(old);
		expect(merged.modes[retired]).toEqual(old);
		expect(merged.data.likes).toEqual([book, retired]);
		expect(
			await synchronize(db, owner, {
				...base,
				revision: merged.revision,
				kind: "events",
				events: [
					{
						...event,
						id: crypto.randomUUID(),
						idea: old.id,
						edition: retired + "-v1",
					},
				],
			}),
		).toMatchObject({ accepted: [], invalid: [0] });
		expect(await synchronize(db, owner, merge)).toMatchObject({
			duplicates: [merge.id],
		});
		const erase = await synchronize(db, owner, {
			...base,
			revision: merged.revision,
			kind: "erase",
			book,
		});
		if ("error" in erase) throw Error(erase.error);
		expect(erase.epoch).toBe(1);
		expect(erase.data.history[book]).toBeUndefined();
		expect(erase.positions[book]).toBeUndefined();
		expect(erase.modes[book]).toBeUndefined();
		expect(await send()).toEqual({ error: "epoch" });
	} finally {
		try {
			await db.delete(tables.user).where(eq(tables.user.id, owner));
		} finally {
			await db.$client.close();
		}
	}
});

test("a new account can edit preferences after importing a retired sample", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use an isolated test database");
	const db = connect(url, 1);
	const owner = crypto.randomUUID();
	const base = { owner, epoch: 0, revision: 0 };
	const sample = "the-rain-yard-v1-1";
	const data = empty();
	data.taste.samples = [sample];
	try {
		await db
			.insert(tables.user)
			.values({ id: owner, name: "Reader", email: owner + "@example.com" });
		const merged = await synchronize(db, owner, {
			...base,
			kind: "merge",
			id: crypto.randomUUID(),
			guest: { ...base, data, positions: {}, modes: {} },
			choice: "guest",
		});
		if ("error" in merged) throw Error(merged.error);
		expect(merged.data.taste.samples).toEqual([sample]);
		const edit = (revision: number, samples: string[]) =>
			synchronize(db, owner, {
				...base,
				revision,
				kind: "events",
				events: [
					{
						kind: "taste",
						id: crypto.randomUUID(),
						visit: crypto.randomUUID(),
						at: Date.now(),
						version: 1,
						taste: { ...data.taste, large: true, samples, readerVoice: "neha" },
					},
				],
			});
		const changed = await edit(merged.revision, [sample, "meditations-v1-1"]);
		if ("error" in changed) throw Error(changed.error);
		expect(changed.data.taste.large).toBe(true);
		expect(changed.data.taste.readerVoice).toBe("neha");
		expect(changed.invalid).toEqual([]);
		expect(
			await edit(changed.revision, [sample, "the-rain-yard-v1-2"]),
		).toMatchObject({ invalid: [0] });
		const removed = await edit(changed.revision, []);
		if ("error" in removed) throw Error(removed.error);
		expect(removed.data.taste.samples).toEqual([]);
		expect(await edit(removed.revision, [sample])).toMatchObject({
			invalid: [0],
		});
	} finally {
		try {
			await db.delete(tables.user).where(eq(tables.user.id, owner));
		} finally {
			await db.$client.close();
		}
	}
});

test("active sync protects the account before writing and never recreates a deleted reader", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use an isolated _test database");
	const db = connect(url, 2);
	const owner = crypto.randomUUID();
	const user = eq(tables.user.id, owner);
	try {
		await db
			.insert(tables.user)
			.values({ id: owner, email: owner + "@example.com", name: "Reader" });
		await db.insert(tables.readers).values({ userId: owner, data: empty() });
		await db.transaction(async (tx) => {
			expect(await lockReader(tx, owner)).toBeDefined();
			// A second connection must wait on the user before it can cascade.
			const unlocked = await db
				.select({ id: tables.user.id })
				.from(tables.user)
				.where(user)
				.for("update", { skipLocked: true });
			expect(unlocked).toHaveLength(0);
			await tx
				.insert(tables.receipts)
				.values({ userId: owner, id: crypto.randomUUID(), kind: "visit" });
		});
		await db.delete(tables.user).where(user);
		expect(
			await synchronize(db, owner, {
				owner,
				revision: 0,
				epoch: 0,
				kind: "erase",
			}),
		).toEqual({ error: "owner" });
		expect(
			await db
				.select()
				.from(tables.readers)
				.where(eq(tables.readers.userId, owner)),
		).toHaveLength(0);
	} finally {
		await db.delete(tables.user).where(user);
		await db.$client.close();
	}
});
