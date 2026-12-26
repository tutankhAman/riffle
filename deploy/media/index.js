import art from "../../apps/web/src/feed/art.json";

const published = new Set(
	Object.values(art).flatMap(({ covers, prints }) => [covers, prints]),
);

export default {
	async fetch(request, env) {
		const key = new URL(request.url).pathname.slice(1);
		if (!published.has(key)) return new Response(null, { status: 404 });
		if (!["GET", "HEAD"].includes(request.method))
			return new Response(null, {
				status: 405,
				headers: { Allow: "GET, HEAD" },
			});
		const cacheKey = new Request(new URL("/" + key, request.url));
		const cache = caches.default;
		const hit = await cache.match(cacheKey);
		if (hit)
			return request.method === "HEAD"
				? new Response(null, { headers: hit.headers })
				: hit;
		const object = await env.MEDIA.get(key);
		if (!object) return new Response(null, { status: 404 });
		const response = new Response(object.body, {
			headers: {
				"Content-Type": key.endsWith(".jpg") ? "image/jpeg" : "image/webp",
				"Cache-Control": "public, max-age=31536000, immutable",
				"X-Content-Type-Options": "nosniff",
				ETag: object.httpEtag,
			},
		});
		await cache.put(cacheKey, response.clone()).catch(() => {});
		return request.method === "HEAD"
			? new Response(null, { headers: response.headers })
			: response;
	},
};
