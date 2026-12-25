import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	chmod,
	mkdtemp,
	readdir,
	rm,
	stat,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalStore, R2Store, type Store } from "./store";

const bytes = new Uint8Array([3, 2, 1]);
const key = "user-4/edition-v2/file.pdf";
const mime = "application/pdf";
let scratch: string;
beforeEach(async () => {
	scratch = await mkdtemp(join(tmpdir(), "riffle-test-"));
});
afterEach(async () => {
	await rm(scratch, { recursive: true, force: true });
});

test("independent stores replace objects atomically with owner-only files", async () => {
	const root = join(scratch, "one");
	const a: Store = new LocalStore(root);
	const b = new LocalStore(join(scratch, "two"));
	expect(await a.get(key)).toBeNull();
	await Promise.all([a.put(key, bytes, mime), a.put(key, bytes, mime)]);
	expect(await b.get(key)).toBeNull();
	expect(Array.from((await new LocalStore(root).get(key)) ?? [])).toEqual([
		3, 2, 1,
	]);
	const files = await readdir(root);
	expect(files.length).toBe(1);
	expect((await stat(root)).mode & 0o777).toBe(0o700);
	expect((await stat(join(root, files[0] ?? ""))).mode & 0o777).toBe(0o600);
	await a.put(key, new Uint8Array(), mime);
	expect((await a.get(key))?.byteLength).toBe(0);
	await a.remove(key);
	await a.remove(key);
	expect(await a.get(key)).toBeNull();
});

test("rejects traversal, public directories, symlink roots and linked objects", async () => {
	const root = join(scratch, "objects");
	const store = new LocalStore(root);
	for (const value of [
		"",
		"../../private",
		"a/../b",
		"/x",
		"x//a",
		".",
		"%2f",
		"a\\b",
		"\0",
		"a".repeat(1025),
	]) {
		await expect(store.put(value, bytes, mime)).rejects.toThrow();
		await expect(store.get(value)).rejects.toThrow();
		await expect(store.remove(value)).rejects.toThrow();
	}
	await expect(
		store.put(key, bytes, "audio/wav\r\nX: injected"),
	).rejects.toThrow();
	await store.put(key, bytes, mime);
	const file = join(root, (await readdir(root))[0] ?? "");
	await rm(file);
	const target = join(scratch, "secret");
	await writeFile(target, "private");
	await symlink(target, file);
	await expect(store.get(key)).rejects.toThrow();
	const alias = join(scratch, "alias");
	await symlink(root, alias);
	await expect(new LocalStore(alias).get(key)).rejects.toThrow();
	await chmod(root, 0o755);
	await expect(store.get(key)).rejects.toThrow();
});

const config = {
	accountId: "a".repeat(32),
	bucket: "private-data",
	accessKeyId: "fake-id",
	secretAccessKey: "fake-secret",
};
test("R2 uses a private namespace, preserves MIME, distinguishes absence from failures", async () => {
	const calls: unknown[] = [];
	const store = new R2Store(config, {
		file(path) {
			calls.push(path);
			return { stream: () => new Blob([bytes]).stream() };
		},
		async write(...args) {
			calls.push(args);
			return bytes.length;
		},
		async delete(path) {
			calls.push(path);
		},
	});
	await store.put(key, bytes, mime);
	expect(Array.from((await store.get(key)) ?? [])).toEqual([3, 2, 1]);
	await store.remove(key);
	const path = "private/" + key;
	expect(calls).toEqual([[path, bytes, { type: mime }], path, path]);
	const failing = new R2Store(config, {
		file() {
			throw Object.assign(new Error("secret"), { code: "NoSuchKey" });
		},
		async write() {
			throw new Error("secret");
		},
		async delete() {
			throw new Error("secret");
		},
	});
	expect(await failing.get(key)).toBeNull();
	await expect(failing.put(key, bytes, mime)).rejects.toThrow(
		/^Object write failed$/,
	);
	await expect(failing.remove(key)).rejects.toThrow(/^Object removal failed$/);
	await expect(store.get("../public")).rejects.toThrow();
	expect(
		() => new R2Store({ ...config, accountId: "a.example.org" }),
	).toThrow();
});
test("an access failure is distinct from a miss and a partial write is rejected", async () => {
	const store = new R2Store(config, {
		file() {
			return {
				stream: () =>
					new ReadableStream({
						start(controller) {
							controller.error(
								Object.assign(new Error("secret"), { code: "AccessDenied" }),
							);
						},
					}),
			};
		},
		async write() {
			return 1;
		},
		async delete() {
			throw Object.assign(new Error("secret"), { code: "NoSuchKey" });
		},
	});
	await expect(store.get(key)).rejects.toThrow(/^Object read failed$/);
	await expect(store.put(key, bytes, mime)).rejects.toThrow(
		/^Object write failed$/,
	);
	await expect(
		store.put(key, new Uint8Array(64 * 1024 * 1024 + 1), mime),
	).rejects.toThrow("Invalid object size");
	await store.remove(key);
});
