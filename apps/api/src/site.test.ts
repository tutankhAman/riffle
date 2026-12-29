import { test, expect } from "bun:test";
import { site } from "./site";
import { mkdir, mkdtemp, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("only the integrated shell and hashed web assets can be served", async () => {
	const root = await mkdtemp(join(tmpdir(), "riffle-site-"));
	await mkdir(root + "/assets");
	await writeFile(root + "/index.html", "<title>Riffle</title>");
	await writeFile(root + "/assets/main-12345678.js", "const text=1");
	await writeFile(root + "/assets/book-12345678.webp", new Uint8Array([1, 2]));
	await writeFile(
		root + "/assets/reader-card-12345678.avif",
		new Uint8Array([1, 2]),
	);
	await writeFile(root + "/.env", "private");
	await symlink(root + "/.env", root + "/assets/bad-12345678.js");
	expect(() => site(root)).toThrow();
	await writeFile(root + "/catalog-build", "v1");
	await writeFile(root + "/404.html", "<h1>Page unavailable</h1>");
	const app = site(root);
	const visit = (path: string) =>
		app.handle(
			new Request("http://localhost" + path, {
				headers: { accept: "text/html" },
			}),
		);
	const missing = await visit("/lost/chapter");
	expect(missing.status).toBe(404);
	expect(await missing.text()).toContain("Page unavailable");
	for (const path of ["/api/unknown", "/v1/unknown", "/assets/missing.js"]) {
		const response = await visit(path);
		expect(response.status).toBe(404);
		expect(response.headers.get("content-type")).not.toContain("text/html");
	}
	const read = (path: string) =>
		app.handle(
			new Request("http://localhost" + path, {
				headers: { "accept-encoding": "gzip" },
			}),
		);
	const html = await read("/");
	expect(html.status).toBe(200);
	expect(html.headers.get("content-security-policy")).toContain(
		"frame-ancestors 'none'",
	);
	for (const route of [
		"/for-you",
		"/friends",
		"/friends/join/sam",
		"/discover",
		"/volume/book-v1-1/4?resume",
		"/source/mirror/3",
		"/library",
		"/login/signup",
	]) {
		const response = await read(route);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toContain("text/html");
		expect(response.headers.get("cache-control")).toBe("no-cache");
	}
	const card = await read("/assets/reader-card-12345678.avif");
	expect(card.headers.get("content-type")).toBe("image/avif");
	expect(card.headers.get("cache-control")).toContain("immutable");
	const art = await read("/assets/book-12345678.webp");
	expect(art.headers.get("content-type")).toBe("image/webp");
	expect(art.headers.get("cache-control")).toContain("immutable");
	const js = await read("/assets/main-12345678.js");
	expect(js.headers.get("cache-control")).toContain("immutable");
	expect(js.headers.get("content-encoding")).toBe("gzip");
	expect(new TextDecoder().decode(Bun.gunzipSync(await js.bytes()))).toBe(
		"const text=1",
	);
	for (const path of [
		"/.env",
		"/assets/bad-12345678.js",
		"/assets/book.webp",
		"/assets/main-12345678.js.map",
		"/fixtures/next.json",
		"/v1/missing",
		"/api/auth/missing",
		"/.riffle/private",
		"/catalog-build",
	])
		expect((await read(path)).status).toBe(404);
});
