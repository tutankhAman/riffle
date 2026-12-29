// Compare one or more local integrated builds. Never run against a live site.
// Each pass gets its own guest cookie and follows server cursors to exhaustion.
import { performance } from "node:perf_hooks";
const origins = process.argv.slice(2).map((port) => {
	if (!/^\d{4,5}$/.test(port)) throw Error("Pass local port numbers");
	return "http://127.0.0.1:" + port;
});
if (!origins.length) throw Error("Pass local port numbers");
function percentiles(values: number[]) {
	const sorted = values.toSorted((a, b) => a - b);
	const pick = (p: number) =>
		Number(sorted[Math.ceil(p * sorted.length) - 1]!.toFixed(2));
	return { n: values.length, p50: pick(0.5), p95: pick(0.95) };
}
async function run(origin: string) {
	const directory = await fetch(origin + "/v1/directory");
	const groups: { items: { id: string }[] }[] = await directory.json();
	const unseen = new Set(
		groups.flatMap((group) => group.items.map((item) => item.id)),
	);
	const size = unseen.size;
	let cookie = "",
		cursor: string | undefined;
	const server: number[] = [],
		total: number[] = [],
		bytes: number[] = [];
	do {
		const start = performance.now();
		const result = await fetch(origin + "/v1/feed", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin,
				cookie,
				"accept-encoding": "gzip",
			},
			body: JSON.stringify({
				requestId: crypto.randomUUID(),
				locale: "en",
				mode: "mixed",
				genres: ["Fiction"],
				likes: [],
				preferred: [],
				avoided: [],
				recent: [],
				cursor,
			}),
		});
		if (!result.ok) throw Error("Feed HTTP " + result.status);
		cookie ||= result.headers.get("set-cookie")?.split(";")[0] ?? "";
		const page: { cursor: string | null; cards: { id: string }[] } =
			await result.json();
		total.push(performance.now() - start);
		server.push(Number(result.headers.get("server-timing")?.split("dur=")[1]));
		bytes.push(Number(result.headers.get("content-length")));
		if (!page.cards.length) throw Error("Empty page");
		for (const { id } of page.cards)
			if (!unseen.delete(id)) throw Error("Duplicate or unexpected card");
		cursor = page.cursor ?? undefined;
	} while (cursor);
	if (unseen.size) throw Error("Feed stopped early");
	console.log(
		JSON.stringify({
			origin,
			unique: size,
			firstMs: total.shift(),
			firstServerMs: server.shift(),
			continuationMs: percentiles(total),
			serverMs: percentiles(server),
			responseBytes: percentiles(bytes),
		}),
	);
}
for (const origin of origins) await run(origin);
