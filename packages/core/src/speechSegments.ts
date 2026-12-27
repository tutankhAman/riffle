const limit = 450;
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

function boundary(text: string, first: boolean) {
	const target = first ? 140 : limit;
	if (text.length <= target) return text.length;
	let sentence = 0,
		clause = 0,
		word = 0;
	let quoted = false;
	for (const match of text.slice(0, limit + 1).matchAll(/\S+(?=\s)/gu)) {
		const token = match[0];
		const end = match.index + token.length;
		for (const mark of token.match(/[“”"]/g) ?? [])
			quoted = mark === "“" || (mark === '"' && !quoted);
		if ((end > target && (sentence || clause)) || text.length - end < 32) break;
		word = end;
		if (
			end < 40 ||
			quoted ||
			/^(?:Mr|Mrs|Ms|Dr|Prof|Rev|Sr|Jr|St|Capt|[A-Z]|(?:[A-Z]\.)+[A-Z])\.$/u.test(
				token,
			)
		)
			continue;
		if (
			/[.?!।…][”’"')\]]*$/u.test(token) &&
			!/^[a-z]/.test(text[end + 1] ?? "")
		)
			sentence = end;
		else if (/[,;:—][”’"')\]]*$/u.test(token) && end >= 50) clause = end;
	}
	if (text.length <= limit && !sentence && !clause) return text.length;
	if (sentence || clause || word) return sentence || clause || word;
	// A single unusually long token has no whitespace boundary.
	let end = 0;
	for (const part of graphemes.segment(text)) {
		if (part.index + part.segment.length > limit) break;
		end = part.index + part.segment.length;
	}
	if (!end) throw new RangeError("Speech grapheme exceeds segment limit");
	return end;
}

export function speechSegments(source: string) {
	const result: string[] = [];
	let text = source.trim();
	while (text) {
		const end = boundary(text, result.length === 0);
		result.push(text.slice(0, end));
		text = text.slice(end).trimStart();
	}
	return result;
}

// The reading anchor and the API's X-Speech-Offset both use UTF-16 offsets.
// Scan forward rather than searching from zero when a sentence repeats.
export function segmentAt(source: string, offset: number, translated = false) {
	if (!offset) return 0;
	let index = 0,
		from = 0;
	for (const [i, part] of (translated
		? readingSegments(source)
		: speechSegments(source)
	).entries()) {
		const start = source.indexOf(part, from);
		if (start > offset) break;
		index = i;
		from = start + part.length;
	}
	return index;
}

// Keep sentences together for literary translation. Bound longer inputs so
// the translated text still fits the provider's output and validation limits.
export function readingSegments(source: string) {
	return source.length <= 1000 ? [source] : speechSegments(source);
}

// Re-anchor highlights to actual clip boundaries at short natural pauses.
// Offsets refer to the cached translation, even when a sentence repeats.
export function spokenPhrases(text: string) {
	const phrases: { text: string; offset: number }[] = [];
	let start = 0;
	// Prefer a complete clause to a mid-sentence cut. Keep a short tail
	// attached to the preceding phrase rather than speaking it in isolation.
	for (const match of text.matchAll(/\S+/gu)) {
		const end = match.index + match[0].length;
		if (end - start < 32 || text.length - end < 24) continue;
		if (!/[।!?…。.;:,][”’"')\]]*$/u.test(match[0]) && end - start < 140)
			continue;
		phrases.push({ text: text.slice(start, end), offset: start });
		start = end;
		while (/\s/u.test(text.charAt(start))) start++;
	}
	if (start < text.length)
		phrases.push({ text: text.slice(start), offset: start });
	return phrases;
}
