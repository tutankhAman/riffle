import { createStore, promisifyRequest, get, set } from "idb-keyval";
import { empty, schema, type ReaderData } from "@riffle/core/library";

export const db = createStore("riffle-guest", "activity");
export type Identity = "guest" | "preview";
let identity: Identity = "guest";
export function scope(key: string, owner = identity) {
	return owner === "guest" ? key : "preview:" + key;
}
export function selectIdentity(owner: Identity) {
	identity = owner;
}
export async function load(owner: Identity) {
	const data = await get<unknown>(scope("reader:v1", owner), db);
	return data === undefined ? empty() : schema.parse(data);
}
export function persist(data: ReaderData, owner = identity) {
	return set(scope("reader:v1", owner), data, db);
}
export function persistRemoval(
	data: ReaderData,
	ids: readonly string[],
	owner = identity,
) {
	return db("readwrite", (store) => {
		store.put(data, scope("reader:v1", owner));
		for (const id of ids) {
			store.delete(scope("position:v1:" + id, owner));
			store.delete(scope("mode:v1:" + id, owner));
		}
		return promisifyRequest(store.transaction);
	});
}
