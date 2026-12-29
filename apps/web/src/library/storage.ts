import { createStore, promisifyRequest, getMany, set } from "idb-keyval";
import { empty, type ReaderData } from "@riffle/core/library";

export const db = createStore("riffle-guest", "activity");
export type Identity = "guest" | "preview";
let identity: Identity = "guest";
const generationKey = "guest-generation:v1";
let generation: string | undefined;
const resets =
	typeof window === "undefined" || typeof BroadcastChannel === "undefined"
		? undefined
		: new BroadcastChannel("riffle-guest-reset");
let invalidate: (() => void) | undefined;

export function onGuestReset(reset: () => void) {
	invalidate = reset;
	if (resets) resets.onmessage = reset;
}

export function scope(key: string, owner = identity) {
	return owner === "guest" ? key : "preview:" + key;
}
export function selectIdentity(owner: Identity) {
	identity = owner;
}
export async function load(owner: Identity) {
	const [data, token] = await getMany<unknown>(
		[scope("reader:v1", owner), generationKey],
		db,
	);
	const result =
		data === undefined
			? empty()
			: (await import("@riffle/core/librarySchema")).schema.parse(data);
	if (owner === "guest") {
		if (token !== undefined && typeof token !== "string")
			throw Error("Invalid guest generation");
		generation = token;
	}
	return result;
}

// A suspended tab can miss a broadcast. Check its snapshot and write in one
// transaction so it cannot restore a copy cleared by a deletion or merge.
export async function writeGuest(
	change: (store: IDBObjectStore, reset: () => void) => void,
) {
	const expected = generation;
	let stale = false;
	let next: string | undefined;
	await db("readwrite", (store) => {
		const done = promisifyRequest(store.transaction);
		const request = store.get(generationKey);
		request.onsuccess = () => {
			if (request.result !== expected) {
				stale = true;
				return;
			}
			change(store, () => {
				next = crypto.randomUUID();
				store.put(next, generationKey);
			});
		};
		return done;
	});
	if (stale) {
		if (generation === expected) invalidate?.();
		throw Error("Guest data changed in another tab");
	}
	if (next) {
		generation = next;
		resets?.postMessage("reset");
	}
}
export function persistValue(key: string, value: unknown, owner = identity) {
	return owner === "guest"
		? writeGuest((store) => store.put(value, key))
		: set(scope(key, owner), value, db);
}
export function persist(data: ReaderData, owner = identity) {
	return persistValue("reader:v1", data, owner);
}
export function removeAudio(
	store: IDBObjectStore,
	book: string,
	owner: Identity,
) {
	const base = scope("audio:v1:" + book, owner);
	store.delete(base);
	for (const variant of [":translated:", ":voice:"]) {
		const prefix = base + variant;
		store.delete(IDBKeyRange.bound(prefix, prefix + "\uffff"));
	}
}
export function persistRemoval(
	data: ReaderData,
	ids: readonly string[],
	owner = identity,
) {
	function remove(store: IDBObjectStore) {
		store.put(data, scope("reader:v1", owner));
		for (const id of ids) {
			store.delete(scope("position:v1:" + id, owner));
			store.delete(scope("mode:v1:" + id, owner));
			removeAudio(store, id, owner);
		}
	}
	if (owner === "guest")
		return writeGuest((store, reset) => {
			remove(store);
			reset();
		});
	return db("readwrite", (store) => {
		remove(store);
		return promisifyRequest(store.transaction);
	});
}
