import { downloadRelease } from "./download-release";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "../catalog.lock.json";

const root = join(import.meta.dir, "..");
const target = join(root, ".catalog-cache");
const files: Record<string, string> = JSON.parse(
	new TextDecoder().decode(Bun.gunzipSync(await downloadRelease(root, sha256))),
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
