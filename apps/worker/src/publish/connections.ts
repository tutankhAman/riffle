import { mkdir } from "node:fs/promises";
import { reserveReading } from "@riffle/ai/budget";
import { editorialCopy } from "@riffle/db/editorial";
import { loadCatalog } from "@riffle/db/prepared";
import { z } from "zod";

const model = "embeddinggemma-2";
const cache = ".riffle/related";
const embedding = z.array(z.number()).length(768);
const response = z.object({
	data: z.array(z.object({ index: z.number().int().nonnegative(), embedding })),
});

export function vectors(result: unknown, count: number) {
	const rows = response.parse(result).data.sort((a, b) => a.index - b.index);
	if (rows.length !== count || rows.some((row, i) => row.index !== i))
		throw Error("Missing embedding");
	return rows.map(({ embedding: values }) => {
		const norm = Math.hypot(...values);
		if (!Number.isFinite(norm) || norm < 1e-8) throw Error("Invalid vector");
		return values.map((x) => x / norm);
	});
}

async function embed(input: string[], live: boolean) {
	const hash = new Bun.CryptoHasher("sha256")
		.update(JSON.stringify([model, input]))
		.digest("hex");
	const file = Bun.file(cache + "/" + hash + ".json");
	if (await file.exists()) return vectors(await file.json(), input.length);
	const key = process.env.SARVAM_API_KEY;
	if (!live || !key || process.env.CI)
		throw Error("Missing vectors. Use --prepare with an approved budget.");
	// Reserve the full 8192 token context per input at ₹2 per million + 20%.
	reserveReading("embeddings", Math.ceil(8192 * 2.4 * input.length));
	const res = await fetch("https://api.sarvam.ai/v2/embeddings", {
		method: "POST",
		headers: {
			"api-subscription-key": key,
			"content-type": "application/json",
		},
		body: JSON.stringify({ model, input }),
		redirect: "error",
		signal: AbortSignal.timeout(60000),
	});
	if (!res.ok) throw Error("Embeddings HTTP " + res.status);
	const data = await res.json();
	const out = vectors(data, input.length);
	await Bun.write(file, JSON.stringify(data));
	console.log("Embedded", out.length, "ideas");
	return out;
}

type Item = { id: string; book: string; text: string; vector: number[] };
export function neighbours(source: Item, items: Item[]) {
	return items
		.filter((item) => item.book !== source.book && item.text !== source.text)
		.map((item) => ({
			id: item.id,
			score: source.vector.reduce((sum, x, i) => sum + x * item.vector[i]!, 0),
		}))
		.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

async function prepare(live: boolean) {
	await mkdir(cache, { recursive: true });
	const catalog = await loadCatalog();
	const records = catalog
		.filter(
			(book) =>
				book.depth === "complete" &&
				book.rights.distribute &&
				book.rights.excerpt,
		)
		.flatMap((book) =>
			book.ideas.map((idea) => {
				const { id, topic, reveal, answer } = {
					...idea,
					...editorialCopy(idea.id),
				};
				return {
					id,
					book: book.bookId,
					text: topic + ". " + answer + " " + reveal,
				};
			}),
		);
	const items: Item[] = [];
	for (let i = 0; i < records.length; i += 24) {
		const batch = records.slice(i, i + 24);
		const values = await embed(
			batch.map(({ text }) => "task: sentence similarity | query: " + text),
			live,
		);
		items.push(...batch.map((row, j) => ({ ...row, vector: values[j]! })));
	}
	const matches = items.map((item) => ({
		id: item.id,
		related: neighbours(item, items).slice(0, 5),
	}));
	await Bun.write(cache + "/matches.json", JSON.stringify(matches));
	if (live) return;
	// Only reviewed pairs may ship. Re-running with changed content must
	// never silently substitute a different passage.
	const reviews = z
		.record(z.string(), z.tuple([z.string(), z.string().min(1)]))
		.parse(await Bun.file(".catalog-cache/related.json").json());
	const verified = new Set<string>();
	for (const { id, related } of matches) {
		const review = reviews[id];
		if (!review) continue;
		const match = related.find((r) => r.id === review[0]);
		if (!match || match.score < 0.45)
			throw Error("Recheck connection for " + id);
		verified.add(id);
	}
	if (verified.size !== Object.keys(reviews).length)
		throw Error("Check withdrawn ideas");
	console.log("Verified", verified.size, "reviewed connections with", model);
}
if (import.meta.main) {
	const mode = process.argv[2];
	if (mode !== "--prepare" && mode !== "--check")
		throw Error("Choose --prepare or --check");
	await prepare(mode === "--prepare");
}
