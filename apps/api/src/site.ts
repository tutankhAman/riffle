import { readdirSync, readFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { Elysia } from "elysia";

const policy = [
	"default-src 'self'; connect-src 'self' wss://*.sarvam.ai https://openlibrary.org https://covers.openlibrary.org https://archive.org https://*.archive.org",
	"script-src 'self'",
	"font-src 'self' data:",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: blob: https://riffle-art.tutankhaman.workers.dev",
	"media-src 'self' blob: https://riffle-art.tutankhaman.workers.dev",
	"object-src 'none'",
	"frame-ancestors 'none'",
	"base-uri 'none'",
	"form-action 'self'",
].join("; ");

// Only known reader routes get the HTML shell. API and asset misses stay 404s.
export function site(root: string) {
	if (readFileSync(join(root, "catalog-build"), "utf8") !== "v1")
		throw Error("Build the integrated site first");
	const app = new Elysia();
	function add(path: string, name: string, aliases: string[] = []) {
		const file = join(root, name);
		if (!lstatSync(file).isFile()) throw Error("Invalid build");
		const data = readFileSync(file);
		const compressed = /\.(js|css|html)$/.test(name)
			? Bun.gzipSync(data)
			: null;
		const headers = {
			"content-type": Bun.file(file).type,
			"content-security-policy": policy,
			"permissions-policy": "camera=(), microphone=(self), geolocation=()",
			"referrer-policy": "no-referrer",
			"x-content-type-options": "nosniff",
			"cache-control":
				path === "/" || path.endsWith("_nowasm_fallback.js")
					? "no-cache"
					: "public, max-age=31536000, immutable",
			vary: "Accept-Encoding",
		};
		for (const route of [path, ...aliases])
			app.get(route, ({ request }) =>
				compressed &&
				request.headers
					.get("accept-encoding")
					?.split(",")
					.some((v) => v.trim() === "gzip")
					? new Response(compressed, {
							headers: { ...headers, "content-encoding": "gzip" },
						})
					: new Response(data, { headers }),
			);
	}
	const pages = [
		"discover",
		"mode",
		"library",
		"book",
		"idea",
		"read",
		"volume",
		"source",
		"imports",
		"profile",
		"preferences",
		"stats",
		"for-you",
		"friends",
		"onboarding",
		"room",
		"login",
	];
	add(
		"/",
		"index.html",
		pages.flatMap((page) => ["/" + page, "/" + page + "/*"]),
	);
	for (const entry of readdirSync(join(root, "assets"), {
		withFileTypes: true,
	})) {
		if (
			entry.isFile() &&
			(/^(openjpeg|jbig2)_nowasm_fallback\.js$/.test(entry.name) ||
				/^[\w.-]+-[\w-]{8}\.(?:m?js|css|jpg|png|svg|webp|avif|mp3|woff2?)$/.test(
					entry.name,
				))
		)
			add("/assets/" + entry.name, "assets/" + entry.name);
	}
	// A direct browser visit to a broken link must also work without JS.
	const missing = join(root, "404.html");
	if (!lstatSync(missing).isFile()) throw Error("Invalid error page");
	const page = readFileSync(missing);
	app.get("/*", ({ request, status }) => {
		const path = new URL(request.url).pathname;
		if (
			!request.headers.get("accept")?.includes("text/html") ||
			/^\/(?:api|v1|assets|fixtures)(?:\/|$)/.test(path)
		)
			return status(404, { error: "missing" });
		return new Response(page, {
			status: 404,
			headers: {
				"content-type": "text/html; charset=utf-8",
				"content-security-policy": policy,
				"cache-control": "no-store",
				"x-content-type-options": "nosniff",
				"referrer-policy": "no-referrer",
			},
		});
	});
	return app;
}
