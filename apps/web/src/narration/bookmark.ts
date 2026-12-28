import { get } from "idb-keyval";
import { z } from "zod";
import type { PreparedStory } from "@riffle/core/catalog";
import type { AccountPort } from "../account/port";
import { db, persistValue } from "../library/storage";

const bookmark = z.object({
	edition: z.string(),
	block: z.int().nonnegative(),
	segment: z.int().nonnegative(),
	phrase: z.int().nonnegative().optional(),
	seconds: z.number().nonnegative(),
});
export type Bookmark = z.infer<typeof bookmark>;

// The synchronized position contract only supports curated paragraphs. Keep
// arbitrary source offsets within this sign-in, invalidating on any erasure.
const accounts = new WeakMap<AccountPort, Map<string, Bookmark | null>>();

export function bookmarks(
	story: Pick<PreparedStory, "editionId" | "bookId">,
	owner?: AccountPort,
	language?: string,
	voice?: string,
) {
	// Elapsed seconds are specific to the performance, unlike the paragraph anchor.
	const suffix =
		(language ? ":translated:" + language : "") +
		(voice && voice !== "girish" ? ":voice:" + voice : "");
	const key = "audio:v1:" + story.bookId + suffix;
	const session = owner
		? (accounts.get(owner) ?? new Map<string, Bookmark | null>())
		: undefined;
	if (owner && session) accounts.set(owner, session);
	const scoped = owner?.snapshot.epoch + ":" + story.editionId + suffix;
	return {
		async load() {
			const saved = bookmark.safeParse(
				session ? session.get(scoped) : await get(key, db),
			);
			return saved.success && saved.data.edition === story.editionId
				? saved.data
				: null;
		},
		async save(position: Bookmark | null) {
			if (session) session.set(scoped, position);
			else await persistValue(key, position, "guest");
		},
	};
}
