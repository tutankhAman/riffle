import { test, expect } from "bun:test";
import { mkdtemp, rm, mkdir, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256 } from "../catalog.lock.json";

test("offline sync repairs missing indexes and refuses corrupt releases without replacing a good tree", async () => {
	const root = join(import.meta.dir, "..");
	const cwd = await mkdtemp(join(tmpdir(), "riffle-sync-"));
	try {
		await mkdir(join(cwd, "scripts"));
		await mkdir(join(cwd, ".riffle"));
		const archive = ".riffle/" + sha256 + ".json.gz";
		for (const file of [
			"catalog.lock.json",
			"scripts/catalog-sync.ts",
			"scripts/download-release.ts",
			archive,
		])
			await copyFile(join(root, file), join(cwd, file));
		await Bun.write(
			join(cwd, "offline.js"),
			'globalThis.fetch=async()=>new Response("invalid",{headers:{"content-length":"7"}})',
		);
		const sync = () =>
			Bun.spawn(
				[
					process.execPath,
					"--preload",
					"./offline.js",
					"scripts/catalog-sync.ts",
				],
				{ cwd, stdout: "ignore", stderr: "ignore" },
			).exited;
		expect(await sync()).toBe(0);
		const file = Bun.file(join(cwd, ".catalog-cache/editorial.json"));
		const expected = await file.text();
		await rm(file.name!);
		expect(await sync()).toBe(0);
		expect(await file.text()).toBe(expected);
		await Bun.write(join(cwd, archive), "corrupt");
		expect(await sync()).not.toBe(0);
		expect(await file.text()).toBe(expected);
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
}, 15000);
