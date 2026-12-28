import { afterAll, expect, test } from "bun:test";
import { connect, tables } from "@riffle/db";
import { eq, inArray } from "drizzle-orm";
import { createApp } from "../src/app";
import type { suggestions } from "../src/friendSuggestions";

const url = process.env.DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
	throw new Error("Use an isolated _test database");
const db = connect(url);
const origin = "http://localhost:4173";
const app = createApp(db, origin, crypto.randomUUID() + crypto.randomUUID());
afterAll(() => db.$client.close());

test("suggestions rank accepted connections and page only through eligible opt-in readers", async () => {
	const password = crypto.randomUUID();
	const signup = await app.handle(
		new Request(origin + "/api/auth/sign-up/email", {
			method: "POST",
			headers: { origin, "content-type": "application/json" },
			body: JSON.stringify({
				name: "Fern",
				email: crypto.randomUUID() + "@example.com",
				password,
				confirmPassword: password,
			}),
		}),
	);
	expect(signup.ok).toBe(true);
	const owner = (await signup.json()).user.id;
	const cookie = signup.headers.get("set-cookie")!.split(";")[0]!;
	const path = origin + "/v1/me/friends/suggestions";
	const get = (cursor: string | null = null) =>
		app.handle(
			new Request(
				path + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
				{
					headers: { origin, cookie, "x-riffle-owner": owner },
				},
			),
		);
	// Force fallback pages on both sides of the viewer's public UUID.
	const accounts = Array.from({ length: 40 }, (_, i) => ({
		id: crypto.randomUUID(),
		name: "Sample " + i,
		email: crypto.randomUUID() + "@example.com",
	}));
	const profiles = [owner, ...accounts.map((a) => a.id)].map((userId, i) => ({
		userId,
		id: (i === 0 ? "8" : i % 2 ? "f" : "1") + crypto.randomUUID().slice(1),
		handle: "user_" + crypto.randomUUID().slice(0, 18),
		discoverable: i !== 7,
		time: true,
		books: true,
	}));
	const id = (i: number) => profiles[i]!.id;
	const edge = (a: number, b: number, accepted = true) => ({
		sender: id(a),
		recipient: id(b),
		accepted,
	});
	try {
		await db.insert(tables.user).values(accounts);
		await db.insert(tables.friendProfiles).values(profiles);
		await db
			.insert(tables.friendships)
			.values([
				edge(0, 1),
				edge(2, 0),
				edge(3, 0, false),
				edge(0, 4, false),
				edge(1, 5),
				edge(2, 6),
				edge(1, 7),
				edge(2, 7),
				edge(8, 1),
				edge(2, 8),
				edge(3, 9),
				edge(2, 9, false),
				...Array.from({ length: 10 }, (_, i) => edge(1, i + 10)),
			]);
		await db.insert(tables.friendBlocks).values([
			{ blocker: id(5), blocked: id(0) },
			{ blocker: id(0), blocked: id(6) },
		]);
		expect((await get("bad-cursor")).ok).toBe(false);
		const seen = new Set<string>();
		let cursor: string | null = null;
		let last = Infinity;
		do {
			const response = await get(cursor);
			expect(response.status).toBe(200);
			expect(response.headers.get("cache-control")).toContain("no-store");
			const page: Awaited<ReturnType<typeof suggestions>> =
				await response.json();
			expect(page.readers.length).toBeLessThanOrEqual(8);
			if (!cursor)
				expect(page.readers[0]).toMatchObject({ id: id(8), mutual: 2 });
			for (const reader of page.readers) {
				expect(seen.has(reader.id)).toBe(false);
				expect(reader.mutual).toBeLessThanOrEqual(last);
				last = reader.mutual;
				expect(reader).not.toHaveProperty("userId");
				expect(reader).not.toHaveProperty("email");
				expect(reader).not.toHaveProperty("inviteCode");
				expect(reader.sharing.time).toBe(false);
				expect(reader.sharing.books).toBe(false);
				expect(reader.days.every((day) => day === 0)).toBe(true);
				seen.add(reader.id);
			}
			cursor = page.next;
		} while (cursor);
		profiles.forEach((p, i) => expect(seen.has(p.id)).toBe(i >= 8));
		await db
			.update(tables.friendProfiles)
			.set({ discoverable: false })
			.where(eq(tables.friendProfiles.id, id(8)));
		const updated = await (await get()).json();
		expect(updated.readers[0].mutual).toBe(1);
	} finally {
		await db.delete(tables.user).where(
			inArray(
				tables.user.id,
				profiles.map((p) => p.userId),
			),
		);
	}
});
