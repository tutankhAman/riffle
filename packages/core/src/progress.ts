export type Span = { start: number; end: number };

export function union(spans: readonly Span[]) {
	const merged: Span[] = [];
	for (const { start, end } of [...spans].sort((a, b) => a.start - b.start)) {
		if (
			!Number.isSafeInteger(start) ||
			!Number.isSafeInteger(end) ||
			start < 0 ||
			end <= start
		)
			throw new RangeError("Invalid source interval");
		const previous = merged.at(-1);
		if (previous && start <= previous.end)
			previous.end = Math.max(previous.end, end);
		else merged.push({ start, end });
	}
	return merged;
}

export function paragraphRanges(paragraphs: readonly string[]) {
	let end = 0;
	return paragraphs.map((line) => {
		const start = end;
		end += Array.from(line.normalize("NFC")).length;
		return { start, end };
	});
}
export function explored(
	required: readonly string[],
	seen: ReadonlySet<string>,
) {
	return required.length > 0 && required.every((id) => seen.has(id));
}
export function progress({
	ideas,
	finished,
	spans,
	total,
}: {
	ideas: readonly string[];
	finished: ReadonlySet<string>;
	spans: readonly Span[];
	total: number | null;
}) {
	const count = ideas.filter((id) => finished.has(id)).length;
	const units = union(spans).reduce(
		(sum, span) => sum + span.end - span.start,
		0,
	);
	return {
		count,
		ideasPercent: ideas.length ? Math.floor((100 * count) / ideas.length) : 0,
		units,
		sourcePercent:
			total && total > 0
				? Math.min(100, Math.floor((100 * units) / total))
				: null,
	};
}
