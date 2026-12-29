// Rotate books within each group, preserving passage order inside a book.
export function rotate<T extends { id: string; item: { id: string } }>(
	slots: readonly T[],
	seen: ReadonlySet<string>,
): T[] {
	const result: T[] = [];
	for (const repeat of [false, true]) {
		const books = new Map<string, T[]>();
		let remaining = 0;
		for (const slot of slots) {
			if (seen.has(slot.id) !== repeat) continue;
			const book = slot.item.id;
			const queue = books.get(book);
			if (queue) queue.push(slot);
			else books.set(book, [slot]);
			remaining++;
		}
		const queues = [...books.values()];
		while (remaining) {
			const last = result.at(-1)?.item.id;
			// If one book outnumbers all others combined, use it now
			// to leave enough other books to separate its later cards.
			let index = queues.findIndex(
				(q) => q.length * 2 > remaining && q[0]?.item.id !== last,
			);
			if (index < 0) index = queues.findIndex((q) => q[0]?.item.id !== last);
			const [queue] = queues.splice(Math.max(index, 0), 1);
			const slot = queue?.shift();
			if (!queue || !slot) break;
			result.push(slot);
			if (queue.length) queues.push(queue);
			remaining--;
		}
	}
	return result;
}
