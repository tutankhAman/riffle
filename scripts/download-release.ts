import { existsSync } from "node:fs";
import { mkdir, rename, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

export async function downloadRelease(root: string, sha256: string) {
	const archive = join(root, ".riffle", sha256 + ".json.gz");
	const digest = (bytes: Uint8Array) =>
		createHash("sha256").update(bytes).digest("hex");
	const url =
		"https://riffle-catalog.tutankhaman.workers.dev/" + sha256 + ".json.gz";
	async function request(
		part?: number,
		expected?: number,
	): Promise<Uint8Array> {
		for (let attempt = 0; ; attempt++) {
			try {
				const response = await fetch(
					part === undefined ? url : url + "?part=" + part,
					{
						method: part === undefined ? "HEAD" : "GET",
						signal: AbortSignal.timeout(45000),
					},
				);
				if (!response.ok) throw Error("Release HTTP " + response.status);
				if (part === undefined) {
					const size = Number(response.headers.get("content-length"));
					if (
						!Number.isSafeInteger(size) ||
						size < 1 ||
						size > 128 * 1024 * 1024
					)
						throw Error("Invalid release size");
					return new Uint8Array(size);
				}
				const bytes = new Uint8Array(await response.arrayBuffer());
				if (bytes.length !== expected)
					throw Error("Incomplete release part " + part);
				return bytes;
			} catch (error) {
				if (attempt === 2) throw error;
				await delay(1000 * (attempt + 1));
			}
		}
	}

	if (existsSync(archive)) {
		const bytes = await readFile(archive);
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
	if (digest(bytes) !== sha256) throw Error("Release checksum mismatch");
	await mkdir(join(root, ".riffle"), { recursive: true });
	const tmp = archive + "." + crypto.randomUUID();
	await writeFile(tmp, bytes);
	await rename(tmp, archive);
	return bytes;
}
