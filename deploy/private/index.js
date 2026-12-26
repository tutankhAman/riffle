const origin = "https://riffle-gamma.vercel.app";
const uuid = /^[a-f0-9-]{36}$/;
const ok = () => new Response(null, { status: 204 });
async function cleanup(bucket, prefix) {
	const page = await bucket.list({ prefix, limit: 500 });
	if (page.objects.length) await bucket.delete(page.objects.map((o) => o.key));
	return page.truncated;
}
export default {
	async fetch(request, env) {
		if (
			!env.GATEWAY_KEY ||
			request.headers.get("authorization") !== "Bearer " + env.GATEWAY_KEY
		)
			return new Response(null, { status: 403 });
		const key = new URL(request.url).pathname.slice(1);
		if (key === "dispatch" && request.method === "POST") {
			const job = await request.json();
			if (
				!uuid.test(job.id) ||
				!["process", "purge", "expire"].includes(job.type)
			)
				return new Response(null, { status: 400 });
			await env.IMPORTS.send(job, {
				delaySeconds: job.type === "expire" ? 3600 : 0,
			});
			return ok();
		}
		if (
			!/^(?:narration|private|incoming)\/[a-zA-Z0-9_/.-]+$/.test(key) ||
			key.includes("..")
		)
			return new Response(null, { status: 404 });
		if (request.method === "GET") {
			const file = await env.BUCKET.get(key);
			return file
				? new Response(file.body, {
						headers: { "cache-control": "private,no-store" },
					})
				: new Response(null, { status: 404 });
		}
		if (request.method === "PUT" && request.body) {
			await env.BUCKET.put(key, request.body);
			return ok();
		}
		if (request.method === "DELETE") {
			await env.BUCKET.delete(key);
			return ok();
		}
		return new Response(null, { status: 405 });
	},
	async queue(batch, env) {
		for (const message of batch.messages) {
			const job = message.body;
			if (!uuid.test(job?.id)) continue;
			if (job.type === "purge" || job.type === "expire") {
				const prefix =
					(job.type === "purge" ? "private/" : "incoming/") + job.id + "/";
				if (await cleanup(env.BUCKET, prefix)) await env.IMPORTS.send(job);
			} else if (job.type === "process") {
				const response = await fetch(origin + "/v1/internal/import", {
					method: "POST",
					redirect: "manual",
					headers: {
						authorization: "Bearer " + env.GATEWAY_KEY,
						"content-type": "application/json",
					},
					body: JSON.stringify(job),
					signal: AbortSignal.timeout(90000),
				});
				if (!response.ok) throw Error("Import callback " + response.status);
				if (response.status === 202)
					await env.IMPORTS.send(job, { delaySeconds: 5 });
			}
		}
	},
};
