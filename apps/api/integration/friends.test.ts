import { test, expect, afterAll } from "bun:test";
import { connect } from "@riffle/db";
import { createApp } from "../src/app";

const url = process.env.DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
	throw new Error("Use an isolated _test database");
const db = connect(url);
const origin = "http://localhost:4173";
const app = createApp(db, origin, crypto.randomUUID() + crypto.randomUUID());
afterAll(() => db.$client.close());

type Identity = { cookie: string; owner: string };
const root = "/v1/me/friends";
function call(path: string, who?: Identity, body?: unknown, source = origin) {
	return app.handle(
		new Request(origin + path, {
			method: body ? "POST" : "GET",
			headers: {
				origin: source,
				"content-type": "application/json",
				...(who ? { cookie: who.cookie, "x-riffle-owner": who.owner } : {}),
			},
			...(body ? { body: JSON.stringify(body) } : {}),
		}),
	);
}

async function reader(name: string) {
	const password = crypto.randomUUID();
	const result = await call("/api/auth/sign-up/email", undefined, {
		name,
		password,
		confirmPassword: password,
		email: crypto.randomUUID() + "@example.com",
	});
	expect(result.status).toBe(200);
	const cookie = result.headers.get("set-cookie")!.split(";")[0]!;
	const owner = (await result.json()).user.id;
	return { cookie, owner };
}
async function read(who: Identity, body?: unknown, path = root) {
	const response = await call(path, who, body);
	expect(response.status).toBe(200);
	return response.json();
}

test("friendship is authenticated, mutual, private by default and revocable", async () => {
	const a = await reader("Hazel"),
		b = await reader("Rowan");
	expect((await call(root)).status).toBe(401);
	expect((await call(root, { ...a, owner: b.owner })).status).toBe(403);
	expect(
		(await call(root, a, { type: "rotate" }, "https://elsewhere.test")).status,
	).toBe(403);
	const first = await read(a),
		second = await read(b);
	expect(first.journal.friends).toEqual([]);
	expect(first.journal.sharing.time).toBe(false);
	expect(first.journal.sharing.books).toBe(false);
	const search = root + "/search?q=" + encodeURIComponent(second.me.handle);
	const searchResult = await read(a, undefined, search);
	expect(searchResult.readers).toHaveLength(1);
	const id = searchResult.readers[0].id;
	expect(JSON.stringify(searchResult)).not.toContain(b.owner);
	expect(JSON.stringify(searchResult)).not.toContain("@example.com");
	expect((await call(root, a, { type: "accept", id })).ok).toBe(false);
	expect((await read(a, { type: "request", id })).journal.outgoing).toEqual([
		id,
	]);
	const inbound = await read(b);
	const sender = inbound.journal.incoming[0];
	expect(sender).toBeTruthy();
	expect(
		(await read(b, { type: "accept", id: sender })).journal.friends,
	).toEqual([sender]);
	expect((await read(a)).journal.friends).toEqual([id]);
	await read(a, { type: "goal", id, days: 4 });
	expect((await read(b)).journal.goals[sender]).toBe(4);
	expect((await call(root, a, { type: "remind", id })).ok).toBe(false);
	await read(b, { type: "share", field: "reminders", enabled: true });
	await read(a, { type: "remind", id });
	expect((await read(b)).journal.remindersReceived).toEqual([sender]);
	expect((await call(root, a, { type: "remind", id })).ok).toBe(false);
	await read(b, { type: "log", minutes: 24 });
	let state = await read(a);
	expect(state.readers[0].days[state.todayIndex]).toBe(1);
	await read(b, { type: "share", field: "time", enabled: true });
	state = await read(a);
	expect(state.readers[0].days[state.todayIndex]).toBe(24);
	await read(a, { type: "cheer", id });
	expect((await read(b)).journal.cheersReceived).toEqual([sender]);
	await read(b, { type: "block", id: sender });
	expect((await read(a)).journal.friends).toEqual([]);
	expect((await read(a, undefined, search)).readers).toEqual([]);
	expect((await call(root, a, { type: "request", id })).ok).toBe(false);
	expect(
		(await call(root, a, { type: "join", id: second.inviteCode })).ok,
	).toBe(false);
	await read(b, { type: "unblock", id: sender });
	expect((await read(b)).journal.friends).toEqual([]);
});

test("invitations expire on rotation and can only be claimed once, even concurrently", async () => {
	const a = await reader("Juniper"),
		b = await reader("Sage"),
		c = await reader("Avery");
	const old = (await read(a)).inviteCode;
	const id = (await read(a, { type: "rotate" })).inviteCode;
	expect(id).not.toBe(old);
	expect((await call(root, b, { type: "join", id: old })).ok).toBe(false);
	const preview = await read(b, undefined, root + "/invite/" + id);
	expect(preview.reader.name).toBe("Juniper");
	expect((await read(a)).journal.friends).toEqual([]);
	const results = await Promise.all(
		[b, c].map((who) => call(root, who, { type: "join", id })),
	);
	expect(results.filter((r) => r.ok)).toHaveLength(1);
	const after = await read(a);
	expect(after.journal.referred).toHaveLength(1);
	expect(after.journal.friends).toEqual(after.journal.referred);
	expect(after.inviteCode).not.toBe(id);
});

test("Friends reads account activity without copying the private library", async () => {
	const a = await reader("Harper");
	const initial = await read(a, undefined, "/v1/me/library");
	const day = new Date().toISOString().slice(0, 10);
	await read(
		a,
		{
			owner: a.owner,
			epoch: initial.epoch,
			revision: initial.revision,
			events: [
				{
					at: Date.now(),
					visit: crypto.randomUUID(),
					version: 1,
					idea: "bell",
					edition: "ledger-v1",
					id: crypto.randomUUID(),
					kind: "exposure",
					day,
					blocks: [1],
					context: false,
					ms: 750,
				},
			],
		},
		"/v1/me/events",
	);
	const state = await read(a);
	expect(state.date).toBe(day);
	expect(state.me.days[state.todayIndex]).toBeGreaterThan(0);
	expect(state.journal.todayMinutes).toBe(0);
	expect((await call(root, a, { type: "log", minutes: 1441 })).status).toBe(
		400,
	);
	expect((await call(root, a, { type: "reset" })).ok).toBe(false);
});

async function findReader(viewer: Identity, target: Identity): Promise<string> {
	const { me } = await read(target);
	const result = await read(viewer, undefined, root + "/search?q=" + me.handle);
	return result.readers[0].id;
}

test("crossed requests and simultaneous accept/cancel leave both profiles consistent", async () => {
	const a = await reader("Olive"),
		b = await reader("Cedar");
	const summary = root + "/summary";
	expect((await read(a, undefined, summary)).profile).toBeNull();
	await read(b);
	const first = await findReader(b, a),
		second = await findReader(a, b);
	const sent = await Promise.all([
		call(root, a, { type: "request", id: second }),
		call(root, b, { type: "request", id: first }),
	]);
	expect(sent.map((r) => r.status).sort()).toEqual([200, 409]);
	const [sender, receiver, from, to] = sent[0]!.ok
		? ([a, b, first, second] as const)
		: ([b, a, second, first] as const);
	expect((await read(sender, undefined, summary)).profile.incoming).toBe(0);
	expect((await read(receiver, undefined, summary)).profile.incoming).toBe(1);
	const results = await Promise.all([
		call(root, receiver, { type: "accept", id: from }),
		call(root, sender, { type: "cancel", id: to }),
	]);
	expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	for (const [who, other] of [
		[sender, to],
		[receiver, from],
	] as const) {
		const { journal } = await read(who);
		expect(journal.incoming).toEqual([]);
		expect(journal.outgoing).toEqual([]);
		expect(journal.friends).toEqual(results[0]!.ok ? [other] : []);
		expect((await read(who, undefined, summary)).profile).toMatchObject({
			incoming: 0,
			count: journal.friends.length,
		});
	}
});

test("multiple pending requests count down independently and only friends see shared time", async () => {
	const a = await reader("Lily"),
		b = await reader("Kai"),
		c = await reader("Finn");
	await read(b);
	const id = await findReader(b, a);
	await read(b, { type: "log", minutes: 32 });
	await read(b, { type: "share", field: "time", enabled: true });
	await Promise.all([b, c].map((who) => read(who, { type: "request", id })));
	const incoming = async () =>
		(await read(a, undefined, root + "/summary")).profile.incoming;
	expect(await incoming()).toBe(2);
	const pending = await read(a);
	const kai = pending.readers.find((r: { name: string }) => r.name === "Kai");
	expect(kai.days).not.toContain(32);
	const accepted = await read(a, { type: "accept", id: kai.id });
	expect(await incoming()).toBe(1);
	expect(
		accepted.readers.find((r: { id: string }) => r.id === kai.id).days,
	).toContain(32);
	await read(b, { type: "share", field: "time", enabled: false });
	const final = await read(a, {
		type: "decline",
		id: accepted.journal.incoming[0],
	});
	expect(await incoming()).toBe(0);
	expect(final.readers).toHaveLength(1);
	expect(final.readers[0].days[final.todayIndex]).toBe(1);
});

function edit(who: Identity, handle: string, name: string) {
	const body = new FormData();
	body.set("name", name);
	body.set("handle", handle);
	return app.handle(
		new Request(origin + "/v1/me/profile", {
			method: "PUT",
			headers: { origin, cookie: who.cookie, "x-riffle-owner": who.owner },
			body,
		}),
	);
}

test("usernames are unique across accounts and renaming preserves friends and invitations", async () => {
	const a = await reader("Ivy"),
		b = await reader("Sage"),
		c = await reader("Lin");
	const handle = "ivy_" + crypto.randomUUID().slice(0, 8);
	expect((await edit(a, "no spaces", "No")).status).toBe(400);
	expect((await edit(a, "@" + handle.toUpperCase(), "Ivy Lane")).status).toBe(
		200,
	);
	const initial = await read(a);
	expect(initial.me.handle).toBe(handle);
	const id = await findReader(b, a);
	await read(b, { type: "request", id });
	await read(a, { type: "accept", id: (await read(a)).journal.incoming[0] });
	expect((await edit(b, handle, "Should not save")).status).toBe(409);
	expect((await read(a)).readers[0].name).toBe("Sage");
	const next = handle + ".reads";
	expect((await edit(a, next, "Ivy Park")).status).toBe(200);
	expect((await read(b)).readers[0]).toMatchObject({
		id,
		name: "Ivy Park",
		handle: next,
	});
	expect(
		(await read(b, undefined, root + "/search?q=" + handle)).readers,
	).toEqual([]);
	expect(await findReader(b, a)).toBe(id);
	expect(
		(await read(c, { type: "join", id: initial.inviteCode })).journal.friends,
	).toEqual([id]);
	const claims = await Promise.all([
		edit(b, handle, "Sage"),
		edit(c, handle, "Lin"),
	]);
	expect(claims.map((r) => r.status).sort()).toEqual([200, 409]);
});
