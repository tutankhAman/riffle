import art from "../../apps/web/src/feed/art.json";
import speech from "../../apps/web/src/speech.json";

// Never map an arbitrary request to the shared private bucket.
const banner =
	"art/69b87b83e59528b1cd72a11b3c2c5f9151b0159dba7ef9a145a9a918ad235213.png";
const published = new Set([banner]);
for (const { covers, prints } of Object.values(art)) {
	if (
		!/^art\/[0-9a-f]{64}\.jpg$/.test(covers) ||
		!/^art\/[0-9a-f]{64}\.webp$/.test(prints)
	)
		throw Error("Invalid art key");
	published.add(covers);
	published.add(prints);
}
for (const group of Object.values(speech)) {
	for (const key of Object.values(group)) {
		if (
			!/^public-audio\/(questions|comparisons|previews)\/[a-z0-9-]+-[0-9a-f]{64}\.mp3$/.test(
				key,
			)
		)
			throw Error("Invalid speech key");
		published.add(key);
	}
}

async function serve(request, response) {
	const headers = new Headers(response.headers);
	if (request.method === "HEAD") return new Response(null, { headers });
	const range = request.headers.get("range");
	const validator = request.headers.get("if-range");
	if (!range || (validator && validator !== headers.get("etag")))
		return response;
	// Published clips are small. Cache only the complete file and honor
	// single byte ranges on cache hits and initial reads alike.
	const match = /^bytes=(\d*)-(\d*)$/.exec(range);
	if (!match || (!match[1] && !match[2])) return response;
	const bytes = await response.arrayBuffer();
	const size = bytes.byteLength;
	const start = match[1]
		? Number(match[1])
		: Math.max(0, size - Number(match[2]));
	const end =
		match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
	if (start > end)
		return new Response(null, {
			status: 416,
			headers: { "Content-Range": "bytes */" + size },
		});
	headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
	headers.set("Content-Length", String(end - start + 1));
	return new Response(bytes.slice(start, end + 1), { status: 206, headers });
}

export default {
	async fetch(request, env, ctx) {
		const key = new URL(request.url).pathname.slice(1);
		if (!published.has(key)) return new Response(null, { status: 404 });
		if (!["GET", "HEAD"].includes(request.method))
			return new Response(null, {
				status: 405,
				headers: { Allow: "GET, HEAD" },
			});
		const cacheKey = new Request(new URL("/" + key + "?format=2", request.url));
		const cache = caches.default;
		const hit = await cache.match(cacheKey);
		if (hit) return serve(request, hit);
		const object = await env.MEDIA.get(key);
		if (!object) return new Response(null, { status: 404 });
		const response = new Response(object.body, {
			headers: {
				"Content-Type":
					key === banner
						? "image/png"
						: key.endsWith(".jpg")
							? "image/jpeg"
							: key.endsWith(".mp3")
								? "audio/mpeg"
								: "image/webp",
				"Cache-Control": "public, max-age=31536000, immutable",
				"Accept-Ranges": "bytes",
				"Content-Length": String(object.size),
				"X-Content-Type-Options": "nosniff",
				ETag: object.httpEtag,
			},
		});
		const saving = cache.put(cacheKey, response.clone());
		if (ctx) ctx.waitUntil(saving);
		else await saving;
		return serve(request, response);
	},
};
