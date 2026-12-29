import { schema } from "@riffle/core/librarySchema";
import { empty } from "@riffle/core/library";
import type { Snapshot } from "@riffle/core/sync";
import { get } from "idb-keyval";
import { db, writeGuest, removeAudio } from "../library/storage";

// Read without switching the active account or advancing the guest generation.
export async function guestBookmarks() {
	const value = await get<unknown>("reader:v1", db);
	return value === undefined ? [] : schema.parse(value).saved;
}

export function guestUnchanged(copy: Snapshot, key: string, value: unknown) {
	if (key === "reader:v1") {
		const saved = schema.safeParse(value === undefined ? empty() : value);
		// Normalize old records and property order through the same schema.
		return (
			saved.success &&
			JSON.stringify(saved.data) === JSON.stringify(schema.parse(copy.data))
		);
	}
	const [kind, version, book] = key.split(":");
	if (!book || version !== "v1") return false;
	if (kind === "mode") return copy.modes[book]?.id === value;
	if (kind !== "position") return false;
	const point = copy.positions[book];
	if (!point) return value === undefined;
	return (
		!!value &&
		typeof value === "object" &&
		"id" in value &&
		"paragraph" in value &&
		value.id === point.id &&
		value.paragraph === point.paragraph
	);
}

// Keep the comparison and deletion in one read/write transaction so a
// different tab cannot replace a guest record after we checked it.
export async function clearMergedGuest(
	copy: Snapshot,
	mergeKey: string,
	mergeId: string,
) {
	const records = [
		"reader:v1",
		...Object.keys(copy.data.history).flatMap((book) => [
			"position:v1:" + book,
			"mode:v1:" + book,
		]),
	];
	let unchanged = true;
	await writeGuest((store, reset) => {
		for (const key of records) {
			const request = store.get(key);
			request.onsuccess = () => {
				if (!guestUnchanged(copy, key, request.result)) unchanged = false;
			};
		}
		// IndexedDB executes requests in order, including the final marker read.
		const marker = store.get(mergeKey);
		marker.onsuccess = () => {
			if (!unchanged || marker.result?.id !== mergeId) {
				unchanged = false;
				return;
			}
			for (const key of records) store.delete(key);
			for (const book of Object.keys(copy.data.history))
				removeAudio(store, book, "guest");
			store.delete(mergeKey);
			reset();
		};
	});
	return unchanged;
}
