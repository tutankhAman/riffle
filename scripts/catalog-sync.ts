import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "../catalog.lock.json";

const root = join(import.meta.dir, "..");
const target = join(root, ".catalog-cache");
const archive = join(root, ".riffle", sha256 + ".json.gz");
const digest = (bytes: Uint8Array) =>
	new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
const url =
	"https://riffle-catalog.tutankhaman.workers.dev/" + sha256 + ".json.gz";
async function request(part?: number, expected?: number): Promise<Uint8Array> {
	for (let attempt = 0; ; attempt++) {
		try {
			const response = await fetch(
				part === undefined ? url : url + "?part=" + part,
				{
					method: part === undefined ? "HEAD" : "GET",
					signal: AbortSignal.timeout(45000),
				},
			);
			if (!response.ok) throw Error("Catalog HTTP " + response.status);
			if (part === undefined) {
				const size = Number(response.headers.get("content-length"));
				if (!Number.isSafeInteger(size) || size < 1 || size > 128 * 1024 * 1024)
					throw Error("Invalid catalog size");
				return new Uint8Array(size);
			}
			const bytes = new Uint8Array(await response.arrayBuffer());
			if (bytes.length !== expected)
				throw Error("Incomplete catalog part " + part);
			return bytes;
		} catch (error) {
			if (attempt === 2) throw error;
			await Bun.sleep(1000 * (attempt + 1));
		}
	}
}
async function download() {
	const local = Bun.file(archive);
	if (await local.exists()) {
		const bytes = await local.bytes();
		if (digest(bytes) === sha256) return bytes;
	}
	const bytes = await request();
	const chunk = 512 * 1024;
	let next = 0;
	async function worker() {
		while (next * chunk < bytes.length) {
			const part = next++;
			const start = part * chunk;
			bytes.set(
				await request(part, Math.min(chunk, bytes.length - start)),
				start,
			);
		}
	}
	await Promise.all(Array.from({ length: 6 }, worker));
	if (digest(bytes) !== sha256) throw Error("Catalog checksum mismatch");
	await mkdir(join(root, ".riffle"), { recursive: true });
	const tmp = archive + "." + crypto.randomUUID();
	await Bun.write(tmp, bytes);
	await rename(tmp, archive);
	return bytes;
}
const files: Record<string, string> = JSON.parse(
	new TextDecoder().decode(Bun.gunzipSync(await download())),
);
const paths = Object.keys(files);
async function matches() {
	if (!(await Bun.file(join(target, "retired.json")).exists())) return false;
	const existing = [
		...new Bun.Glob("**/*").scanSync({ cwd: target, onlyFiles: true }),
	];
	if (existing.length !== paths.length) return false;
	for (const path of existing)
		if ((await Bun.file(join(target, path)).text()) !== files[path])
			return false;
	return true;
}
if (!(await matches())) {
	const staging = await mkdtemp(target + "-");
	try {
		for (const [path, text] of Object.entries(files)) {
			if (path.startsWith("/") || path.includes("..") || path.includes("\\"))
				throw Error("Invalid catalog path");
			await Bun.write(join(staging, path), text);
		}
		const old = staging + ".old";
		try {
			await rename(target, old);
		} catch (e) {
			if (e.code !== "ENOENT") throw e;
		}
		try {
			await rename(staging, target);
		} catch (e) {
			await rename(old, target);
			throw e;
		}
		await rm(old, { recursive: true, force: true });
	} finally {
		await rm(staging, { recursive: true, force: true });
	}
	console.log("Restored " + paths.length + " catalog files from " + sha256);
}
