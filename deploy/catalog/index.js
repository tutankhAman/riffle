// Only reviewed public archives. Keep earlier releases available to older checkouts.
const releases = new Set([
	"b09c3aadf4386e353bca3f2113868ab19a6cfef48c84486bc535802f78735c82",
	"2b07ea3bc0e7b1b0c7b2259019c39f6eceadf1348b5c053e8fbd2c1ff874187c",
]);
export default {
	async fetch(request, env, ctx) {
		const match = /^\/([a-f0-9]{64})\.json\.gz$/.exec(
			new URL(request.url).pathname,
		);
		if (!match || !releases.has(match[1]))
			return new Response(null, { status: 404 });
		if (!["GET", "HEAD"].includes(request.method))
			return new Response(null, { status: 405 });
		const key = "catalog/" + match[1] + ".json.gz";
		const part = new URL(request.url).searchParams.get("part");
		const chunk = 512 * 1024;
		if (part !== null && !/^(0|[1-9]\d{0,2})$/.test(part))
			return new Response(null, { status: 400 });
		const offset = Number(part) * chunk;
		const cache = ctx && caches.default;
		const cacheKey = new Request(
			new URL(
				"/" + match[1] + ".json.gz" + (part === null ? "" : "?part=" + part),
				request.url,
			),
		);
		if (cache && request.method === "GET") {
			const hit = await cache.match(cacheKey);
			if (hit) return hit;
		}
		const obj =
			request.method === "HEAD"
				? await env.MEDIA.head(key)
				: await env.MEDIA.get(
						key,
						part === null ? {} : { range: { offset, length: chunk } },
					);
		if (!obj) return new Response(null, { status: 404 });
		const length =
			part === null ? obj.size : Math.min(chunk, obj.size - offset);
		if (length <= 0) return new Response(null, { status: 416 });
		const response = new Response(obj.body ?? null, {
			headers: {
				"Content-Type": "application/gzip",
				"Content-Length": String(length),
				"Cache-Control": "public, max-age=31536000, immutable",
				"X-Content-Type-Options": "nosniff",
			},
		});
		if (cache && request.method === "GET")
			ctx.waitUntil(cache.put(cacheKey, response.clone()));
		return response;
	},
};
