import { beforeEach, afterEach, test, expect } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalStore } from "@riffle/infrastructure";
import { speechKey, reserveBulbul, type Clip } from "@riffle/ai/speech";
import { isActive, release } from "./release";

let root: string;
let store: LocalStore;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "riffle-bulbul-"));
	store = new LocalStore(join(root, "media"));
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});
const en: Clip = {
	idea: "gate",
	locale: "en",
	text: "Who?",
	scope: "public/crow-v1",
};
const hi: Clip = { ...en, locale: "hi", text: "कौन?" };
const catalog = async () => [en, hi];
const key = speechKey("bulbul", en);
function audio() {
	const bytes = new Uint8Array(144 * 6);
	for (let i = 0; i < bytes.length; i += 144)
		bytes.set([255, 243, 100, 196], i);
	return bytes;
}

async function reviewedActivation() {
	const { hash, reviewHash } = await release(store, catalog, {
		kind: "preview",
	});
	if (!reviewHash) throw Error("Expected a complete preview");
	return { kind: "activate", hash, reviewHash } as const;
}

test("the cumulative INR ceiling includes a 20% reserve and retains failed attempts", () => {
	const path = join(root, "ledger.db");
	for (const policy of [
		undefined,
		"",
		"0",
		"-1",
		"unlimited",
		"Infinity",
		"1e6",
	]) {
		expect(() => reserveBulbul(path, policy, en)).toThrow();
	}
	expect(() => reserveBulbul(path, "0.009599", en)).toThrow();
	reserveBulbul(path, "0.0096", en);
	expect(() => reserveBulbul(path, "0.0096", hi)).toThrow();
});

test("preview, partial generation and restart never repurchase a stored variant", async () => {
	await store.put(speechKey("flux", en), audio(), "audio/mpeg");
	const preview = await release(store, catalog, { kind: "preview" });
	expect(preview).toMatchObject({
		variants: 2,
		missing: 2,
		reviewHash: null,
		generated: 0,
		active: false,
		en: 4,
		hi: 4,
		missingCharacters: 8,
		estimateINR: 0.016,
		reserveINR: 0.0192,
	});
	expect(preview.missingKeys).toContain(key);
	const calls: string[] = [];
	const generate = {
		kind: "generate",
		hash: preview.hash,
		synthesize: async (clip: Clip) => {
			calls.push(clip.locale);
			return audio();
		},
	} as const;
	expect(
		await release(store, catalog, { ...generate, limit: 1 }),
	).toMatchObject({ generated: 1, missing: 1 });
	await expect(
		release(store, catalog, {
			kind: "activate",
			hash: preview.hash,
			reviewHash: preview.hash,
		}),
	).rejects.toThrow("Incomplete release");
	expect(await isActive(store, key)).toBe(false);
	expect(await release(store, async () => [hi, en], generate)).toMatchObject({
		generated: 1,
		missing: 0,
		active: false,
	});
	const activate = await reviewedActivation();
	expect(await release(store, catalog, activate)).toMatchObject({
		active: true,
	});
	expect(await isActive(store, key)).toBe(true);
	expect(await isActive(store, speechKey("flux", en))).toBe(false);
	expect(await release(store, catalog, generate)).toMatchObject({
		generated: 0,
		active: true,
	});
	expect(calls.sort()).toEqual(["en", "hi"]);
});

test("invalid pairs, corrupt audio and changed approvals cannot replace an active release", async () => {
	const { hash } = await release(store, catalog, { kind: "preview" });
	const generate = {
		kind: "generate",
		hash,
		synthesize: async () => audio(),
	} as const;
	await release(store, catalog, generate);
	const activate = await reviewedActivation();
	await release(store, catalog, activate);
	const original = await store.get("release/active.json");
	for (const clips of [
		[],
		[en],
		[hi, en, en],
		[en, { ...hi, scope: "public/other-v1" }],
		[hi, { ...en, text: "Changed?" }],
	]) {
		await expect(release(store, async () => clips, activate)).rejects.toThrow();
	}
	const modified = audio();
	modified[20] = 1;
	await store.put(key, modified, "audio/mpeg");
	expect(await isActive(store, key)).toBe(false);
	await store.put(key, new Uint8Array([1, 2]), "audio/mpeg");
	await expect(release(store, catalog, activate)).rejects.toThrow();
	expect(await store.get("release/active.json")).toEqual(original);
	await store.remove(key);
	expect(await isActive(store, key)).toBe(false);
});

test("withdrawal during generation or verification prevents publication", async () => {
	let approved = true;
	const eligible = async () => (approved ? [en, hi] : []);
	const { hash } = await release(store, eligible, { kind: "preview" });
	await expect(
		release(store, eligible, {
			kind: "generate",
			hash,
			synthesize: async () => {
				approved = false;
				return audio();
			},
		}),
	).rejects.toThrow();
	for (const clip of [en, hi])
		expect(await store.get(speechKey("bulbul", clip))).toBeNull();
	await release(store, catalog, {
		kind: "generate",
		hash,
		synthesize: async () => audio(),
	});
	const activate = await reviewedActivation();
	let checks = 0;
	await expect(
		release(store, async () => (++checks === 1 ? [en, hi] : []), activate),
	).rejects.toThrow();
	expect(await store.get("release/active.json")).toBeNull();
});

test("overlapping generators share each paid miss, including across ledger connections", async () => {
	const path = join(root, "ledger.db");
	reserveBulbul(path, "100", en);
	expect(() => reserveBulbul(path, "100", en)).toThrow("in progress");
	const { hash } = await release(store, catalog, { kind: "preview" });
	const calls: string[] = [];
	const generate = {
		kind: "generate",
		hash,
		synthesize: async (clip: Clip) => {
			calls.push(clip.locale);
			await Bun.sleep(10);
			return audio();
		},
	} as const;
	await Promise.all([
		release(store, catalog, generate),
		release(store, catalog, generate),
	]);
	expect(calls.sort()).toEqual(["en", "hi"]);
});

test("invalid catalog language and corrupted approval files fail closed", async () => {
	await expect(
		release(store, async () => [en, { ...hi, text: "English only" }], {
			kind: "preview",
		}),
	).rejects.toThrow();
	await store.put(key, audio(), "audio/mpeg");
	await store.put(
		"release/active.json",
		new TextEncoder().encode('{"version":1,"assets":['),
		"application/json",
	);
	expect(await isActive(store, key)).toBe(false);
});

test("a timed out generation keeps the first clip private and resumes only the missing clip", async () => {
	const { hash } = await release(store, catalog, { kind: "preview" });
	let count = 0;
	await expect(
		release(store, catalog, {
			kind: "generate",
			hash,
			synthesize: async () => {
				if (++count === 2) throw Error("timeout");
				return audio();
			},
		}),
	).rejects.toThrow("timeout");
	expect(await store.get("release/active.json")).toBeNull();
	expect(
		await release(store, catalog, {
			kind: "generate",
			hash,
			synthesize: async () => audio(),
		}),
	).toMatchObject({ generated: 1, missing: 0 });
});

test("a valid replacement MP3 cannot be activated with the previous review", async () => {
	for (const clip of [en, hi])
		await store.put(speechKey("bulbul", clip), audio(), "audio/mpeg");
	const activate = await reviewedActivation();
	await release(store, catalog, activate);
	const previous = await store.get("release/active.json");
	const replacement = audio();
	replacement[20] = 1;
	await store.put(key, replacement, "audio/mpeg");
	await expect(release(store, catalog, activate)).rejects.toThrow(
		"Release audio changed",
	);
	expect(await store.get("release/active.json")).toEqual(previous);
	expect(await isActive(store, key)).toBe(false);
	const reviewed = await reviewedActivation();
	expect(reviewed.hash).toBe(activate.hash);
	expect(reviewed.reviewHash).not.toBe(activate.reviewHash);
	expect((await release(store, async () => [hi, en], reviewed)).active).toBe(
		true,
	);
	expect(await isActive(store, key)).toBe(true);
});

test("a catalog hash alone cannot approve a complete but unreviewed release", async () => {
	for (const clip of [en, hi])
		await store.put(speechKey("bulbul", clip), audio(), "audio/mpeg");
	const activate = await reviewedActivation();
	for (const reviewHash of ["", activate.hash]) {
		await expect(
			release(store, catalog, { ...activate, reviewHash }),
		).rejects.toThrow("Release audio changed");
	}
	expect(await store.get("release/active.json")).toBeNull();
	await release(store, catalog, activate);
	const bytes = await store.get("release/active.json");
	if (!bytes) throw Error("Expected a published pointer");
	const manifest = JSON.parse(new TextDecoder().decode(bytes));
	manifest.reviewHash = activate.hash;
	await store.put(
		"release/active.json",
		new TextEncoder().encode(JSON.stringify(manifest)),
		"application/json",
	);
	expect(await isActive(store, key)).toBe(false);
});
