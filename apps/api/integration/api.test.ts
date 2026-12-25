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
async function call(
	path: string,
	cookie = "",
	body?: unknown,
	method = body ? "POST" : "GET",
) {
	return app.handle(
		new Request(origin + path, {
			method,
			headers: { cookie, origin, "content-type": "application/json" },
			...(body ? { body: JSON.stringify(body) } : {}),
		}),
	);
}
async function register() {
	const email = crypto.randomUUID() + "@example.com";
	const password = crypto.randomUUID();
	const result = await call("/api/auth/sign-up/email", "", {
		email,
		name: "Reader",
		password,
	});
	expect(result.status).toBe(200);
	const cookie = result.headers.get("set-cookie")?.split(";")[0];
	if (!cookie) throw new Error("Missing session");
	return { cookie, password, email };
}
test("reader returns only permitted aligned paragraphs", async () => {
	const book = await call("/v1/books/ledger");
	expect(book.status).toBe(200);
	expect((await book.json()).chapters).toHaveLength(3);
	const response = await call(
		"/v1/editions/ledger-v1/reader?idea=bell&paragraph=2",
	);
	expect(response.status).toBe(200);
	const result = await response.json();
	expect(result.en[1]).toContain("bell rings twice");
	expect(result.hi.length).toBe(result.en.length);
	for (const pair of [
		"power-v1/reader?idea=david&paragraph=1",
		"ledger-v1/reader?idea=bell&paragraph=70",
		"ledger-v1/reader?idea=tide&paragraph=1",
	]) {
		expect((await call("/v1/editions/" + pair)).status).toBe(404);
	}
});
test("a revoked session is unusable", async () => {
	const { cookie, email } = await register();
	const who = await call("/api/auth/get-session", cookie);
	expect((await who.json()).user.email).toBe(email);
	expect((await call("/api/auth/sign-out", cookie, {})).status).toBe(200);
	expect(await (await call("/api/auth/get-session", cookie)).json()).toBeNull();
});
