import { Buffer } from "node:buffer";
import {
	bulbulCost,
	bulbulPayload,
	mp3,
	speechKey,
	type Clip,
} from "@riffle/ai/speech";
import type { Store } from "@riffle/infrastructure";

type Catalog = () => Promise<readonly Clip[]>;
type Action =
	| { kind: "preview" }
	| { kind: "activate"; hash: string; reviewHash: string }
	| {
			kind: "generate";
			hash: string;
			limit?: number;
			synthesize: (clip: Clip) => Promise<Uint8Array>;
			approved?: (clip: Clip) => Promise<boolean>;
	  };

const pointer = "release/active.json";
const validKey = /^bulbul\/[a-f0-9]{64}\.mp3$/;
type Asset = { key: string; digest: string };
function digest(input: Uint8Array | string) {
	return new Bun.CryptoHasher("sha256").update(input).digest("hex");
}

// The catalog hash identifies the requested variants. Review also binds
// each variant to its exact bytes, in the same deterministic key order.
function audioReview(assets: readonly Asset[]) {
	return digest(JSON.stringify(assets.map(({ key, digest }) => [key, digest])));
}

async function plan(catalog: Catalog) {
	const variants = new Map<string, Clip>();
	const pairs = new Map<string, string>();
	const characters = { en: 0, hi: 0 };
	for (const raw of await catalog()) {
		const clip = Object.freeze({ ...raw });
		const { idea, scope, locale, text } = clip;
		if (
			!/^public\/[a-z0-9-]+$/.test(scope) ||
			!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(idea) ||
			!(
				locale === "hi" ? /(?=\p{Script=Devanagari})\p{Letter}/u : /[A-Za-z]/
			).test(text)
		)
			throw Error("Invalid release clip");
		bulbulPayload(clip);
		const pair = idea + "/" + locale;
		if (pairs.has(pair)) throw Error("Duplicate release variant");
		pairs.set(pair, scope);
		characters[locale] += Array.from(text).length;
		variants.set(speechKey("bulbul", clip), clip);
	}
	if (!variants.size) throw Error("Empty release");
	for (const { idea, scope } of variants.values()) {
		if (pairs.get(idea + "/en") !== scope || pairs.get(idea + "/hi") !== scope)
			throw Error("Missing bilingual release pair");
	}
	const keys = [...variants.keys()].sort((a, b) => a.localeCompare(b, "en"));
	return { variants, keys, hash: digest(JSON.stringify(keys)), characters };
}

async function activeManifest(store: Store) {
	const bytes = await store.get(pointer);
	if (!bytes) return;
	try {
		const parsed = JSON.parse(new TextDecoder().decode(bytes));
		if (
			parsed?.version !== 2 ||
			!Array.isArray(parsed.assets) ||
			!parsed.assets.length
		)
			return;
		const assets = new Map<string, string>();
		for (const item of parsed.assets) {
			if (
				typeof item?.key !== "string" ||
				!validKey.test(item.key) ||
				typeof item.digest !== "string" ||
				!/^[a-f0-9]{64}$/.test(item.digest) ||
				assets.has(item.key)
			)
				return;
			assets.set(item.key, item.digest);
		}
		if (
			digest(JSON.stringify([...assets.keys()])) !== parsed.hash ||
			audioReview(parsed.assets) !== parsed.reviewHash
		)
			return;
		return { hash: parsed.hash as string, assets };
	} catch {
		return;
	}
}

export async function isActive(
	store: Store,
	key: string,
	bytes?: Uint8Array,
): Promise<boolean> {
	if (!validKey.test(key)) return false;
	const expected = (await activeManifest(store))?.assets.get(key);
	if (!expected) return false;
	const audio = bytes ?? (await store.get(key));
	return !!audio && digest(audio) === expected;
}

type Generate = Extract<Action, { kind: "generate" }>;
async function generate(
	store: Store,
	catalog: Catalog,
	action: Generate,
	clip: Clip,
	key: string,
) {
	const approved = async () =>
		action.approved
			? action.approved(clip)
			: (await catalog()).some((c) => speechKey("bulbul", c) === key);
	if (!(await approved())) throw Error("Release clip withdrawn");
	const audio = mp3(Buffer.from(await action.synthesize(clip)));
	if (!(await approved())) throw Error("Release clip withdrawn");
	await store.put(key, audio, "audio/mpeg");
	// A withdrawal can race the local atomic rename. Recheck before accepting it.
	if (!(await approved())) {
		await store.remove(key);
		throw Error("Release clip withdrawn");
	}
	return digest(audio);
}

function audioHash(bytes: Uint8Array | null) {
	if (!bytes) return;
	try {
		return digest(mp3(Buffer.from(bytes)));
	} catch {
		return;
	}
}

// Only one writer for a local store at a time. A waiting batch rereads the
// cache, so overlapping commands never synthesize the same missing clip.
const writes = new WeakMap<Store, Promise<void>>();
export async function release(store: Store, catalog: Catalog, action: Action) {
	if (action.kind === "preview") return run(store, catalog, action);
	const previous = writes.get(store);
	let unlock!: () => void;
	const done = new Promise<void>((resolve) => {
		unlock = resolve;
	});
	writes.set(store, done);
	try {
		await previous;
		return await run(store, catalog, action);
	} finally {
		unlock();
		if (writes.get(store) === done) writes.delete(store);
	}
}
async function run(store: Store, catalog: Catalog, action: Action) {
	const { variants, keys, hash, characters } = await plan(catalog);
	if (action.kind !== "preview" && action.hash !== hash)
		throw Error("Release catalog changed");
	const limit =
		action.kind === "generate" ? (action.limit ?? variants.size) : 0;
	if (!Number.isSafeInteger(limit) || limit < 0)
		throw Error("Invalid generation limit");
	const previous = await activeManifest(store);
	const assets: Asset[] = [];
	const missingKeys: string[] = [];
	let generated = 0;
	let missingCharacters = 0;
	for (const key of keys) {
		const clip = variants.get(key)!;
		let checksum = audioHash(await store.get(key));
		if (!checksum && action.kind === "generate" && generated < limit) {
			checksum = await generate(store, catalog, action, clip, key);
			generated++;
		}
		if (checksum) assets.push({ key, digest: checksum });
		else {
			missingKeys.push(key);
			missingCharacters += Array.from(clip.text).length;
		}
	}
	const reviewHash = missingKeys.length === 0 ? audioReview(assets) : null;
	let active =
		previous?.hash === hash &&
		missingKeys.length === 0 &&
		assets.every((a) => previous.assets.get(a.key) === a.digest);
	if (action.kind === "activate") {
		if (!reviewHash) throw Error("Incomplete release");
		if (action.reviewHash !== reviewHash) throw Error("Release audio changed");
		if ((await plan(catalog)).hash !== hash)
			throw Error("Release catalog changed");
		// LocalStore.put syncs a temporary file before one atomic rename. No
		// published pointer changes during preparation or partial generation.
		if (!active)
			await store.put(
				pointer,
				new TextEncoder().encode(
					JSON.stringify({ version: 2, hash, reviewHash, assets }),
				),
				"application/json",
			);
		active = true;
	}
	const { estimateINR, reserveINR } = bulbulCost(missingCharacters);
	return {
		hash,
		reviewHash: action.kind === "preview" ? reviewHash : null,
		variants: variants.size,
		generated,
		active,
		...characters,
		missing: missingKeys.length,
		missingKeys,
		missingCharacters,
		estimateINR,
		reserveINR,
	};
}
