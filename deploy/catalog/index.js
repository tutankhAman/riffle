// Only reviewed public archives. Keep earlier releases available to older checkouts.
const releases = new Set([
	"2b07ea3bc0e7b1b0c7b2259019c39f6eceadf1348b5c053e8fbd2c1ff874187c",
]);
export default {
	async fetch(request, env) {
		const match = /^\/([a-f0-9]{64})\.json\.gz$/.exec(
			new URL(request.url).pathname,
		);
		if (!match || !releases.has(match[1]))
			return new Response(null, { status: 404 });
		if (!["GET", "HEAD"].includes(request.method))
			return new Response(null, { status: 405 });
		const key = "catalog/" + match[1] + ".json.gz";
		const obj =
			request.method === "HEAD"
				? await env.MEDIA.head(key)
				: await env.MEDIA.get(key);
		if (!obj) return new Response(null, { status: 404 });
		return new Response(obj.body ?? null, {
			headers: {
				"Content-Type": "application/gzip",
				"Content-Length": String(obj.size),
				"Cache-Control": "public, max-age=31536000, immutable",
				"X-Content-Type-Options": "nosniff",
			},
		});
	},
};
