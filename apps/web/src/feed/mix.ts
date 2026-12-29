// Offset counts classics dropped from the front of the rolling catalog.
// A private card needs a following classic, even at a page boundary.
export function mix<C, P>(
	stories: readonly C[],
	queue: readonly P[],
	offset: number,
) {
	const feed: (C | P)[] = [];
	for (const [i, story] of stories.entries()) {
		feed.push(story);
		const position = offset + i;
		if (position % 4 || i + 1 === stories.length) continue;
		const slot = queue[position / 4];
		if (slot !== undefined) feed.push(slot);
	}
	return feed;
}

export function seenCards(owner?: string): Set<string> {
	if (!owner) return new Set();
	try {
		return new Set(
			JSON.parse(
				sessionStorage.getItem(`riffle:discover-seen:${owner}`) ?? "[]",
			),
		);
	} catch {
		return new Set();
	}
}

export function rememberCard(owner: string, id: string) {
	const seen = seenCards(owner);
	if (seen.has(id)) return;
	seen.add(id);
	try {
		sessionStorage.setItem(
			`riffle:discover-seen:${owner}`,
			JSON.stringify([...seen]),
		);
	} catch {
		// The running feed still uses each queue entry once without storage.
	}
}
