import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

export const root = resolve(import.meta.dir, "../../../..");
const bucket = "riffle-production-private";
const base = "https://api.cloudflare.com/client/v4/accounts";
const manifest = resolve(root, "apps/web/src/speech.json");
type Group = "questions" | "comparisons" | "previews";
type Tracks = Record<Group, Record<string, string>>;
export const digest = (bytes: Uint8Array) =>
	createHash("sha256").update(bytes).digest("hex");
export function writeManifest(path: string, data: unknown) {
	const tmp = path + "." + process.pid + ".tmp";
	writeFileSync(tmp, JSON.stringify(data, null, "\t") + "\n");
	renameSync(tmp, path);
}
async function connect() {
	// Keep credentials in the operator process. No secret is bundled with the reader.
	const token =
		process.env.CLOUDFLARE_API_TOKEN ||
		JSON.parse(
			execFileSync("bunx", ["wrangler@4.177.0", "auth", "token", "--json"], {
				encoding: "utf8",
				env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
			}),
		).token;
	if (!token) throw Error("Authenticate Wrangler to publish media");
	const headers = { Authorization: "Bearer " + token };
	let account = process.env.CLOUDFLARE_ACCOUNT_ID;
	if (!account) {
		const res = await fetch(base, {
			headers,
			redirect: "error",
			signal: AbortSignal.timeout(15000),
		});
		if (!res.ok)
			throw Error("Cannot identify Cloudflare account " + res.status);
		const accounts = (await res.json()).result;
		if (accounts.length !== 1) throw Error("Set CLOUDFLARE_ACCOUNT_ID");
		account = accounts[0].id;
	}
	if (!account || !/^\w{32}$/.test(account))
		throw Error("Invalid Cloudflare account");
	return async (key: string, body?: Uint8Array) => {
		const url =
			base + "/" + account + "/r2/buckets/" + bucket + "/objects/" + key;
		const mime = key.endsWith(".mp3")
			? "audio/mpeg"
			: key.endsWith(".jpg")
				? "image/jpeg"
				: "image/webp";
		const res = await fetch(url, {
			method: body ? "PUT" : "GET",
			redirect: "error",
			signal: AbortSignal.timeout(30000),
			headers: body
				? { ...headers, "Content-Type": mime, "If-None-Match": "*" }
				: headers,
			...(body ? { body: new Uint8Array(body) } : {}),
		});
		if (!body && res.status === 404) return;
		if (!res.ok) throw Error("R2 " + key + " HTTP " + res.status);
		return res.bytes();
	};
}
let client: ReturnType<typeof connect> | undefined;
export async function storePublic(key: string, bytes: Uint8Array) {
	if (
		!/^(art\/[a-f0-9]{64}\.(jpg|webp)|public-audio\/(questions|comparisons|previews)\/[a-z0-9-]+-[a-f0-9]{64}\.mp3)$/.test(
			key,
		) ||
		!key.endsWith(digest(bytes) + key.slice(key.lastIndexOf("."))) ||
		!bytes.length ||
		bytes.length > 5000000
	)
		throw Error("Invalid public media key or size");
	const send = await (client ??= connect());
	let stored = await send(key);
	if (!stored) {
		await send(key, bytes);
		stored = await send(key);
	}
	if (!stored || digest(stored) !== digest(bytes))
		throw Error("R2 verification failed " + key);
}
export async function publishSpeech(
	group: Group,
	files: Map<string, Uint8Array>,
) {
	const updates: Record<string, string> = {};
	const pending = Array.from(files);
	async function next() {
		for (let entry = pending.pop(); entry; entry = pending.pop()) {
			const [name, bytes] = entry;
			if (!/^[a-z0-9-]+\.mp3$/.test(name))
				throw Error("Invalid audio filename");
			const key =
				"public-audio/" +
				group +
				"/" +
				name.slice(0, -4) +
				"-" +
				digest(bytes) +
				".mp3";
			await storePublic(key, bytes);
			updates[name] = key;
		}
	}
	await Promise.all(Array.from({ length: 4 }, next));
	const data: Tracks = JSON.parse(readFileSync(manifest, "utf8"));
	data[group] = Object.fromEntries(
		Object.entries({ ...data[group], ...updates }).sort(([a], [b]) =>
			a.localeCompare(b),
		),
	);
	writeManifest(manifest, data);
	console.log("Verified R2", group, files.size);
}
