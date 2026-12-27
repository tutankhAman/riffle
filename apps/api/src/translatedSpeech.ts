import { spokenPhrases } from "@riffle/core/speechSegments";
import { Unavailable } from "@riffle/media/jobs";

export function translatedSpeech(
	text: string,
	phrase: number,
	fraction?: number,
) {
	const parts = spokenPhrases(text);
	const index =
		fraction === undefined
			? phrase
			: Math.min(parts.length - 1, Math.floor(fraction * parts.length));
	const part = parts[index];
	if (!part) throw new Unavailable();
	return { ...part, index, count: parts.length };
}

export function speechHeaders(
	headers: Headers,
	part: ReturnType<typeof translatedSpeech>,
) {
	headers.set("X-Translation", encodeURIComponent(part.text));
	headers.set("X-Translation-Offset", String(part.offset));
	headers.set("X-Phrase", String(part.index));
	headers.set("X-Phrase-Count", String(part.count));
}

// Roman section labels are pronounced as individual English letters by TTS.
// Normalize after the cache lookup so existing books use the same label too.
export function readerText(text: string, locale: string) {
	if (locale !== "hi") return text;
	return text.replace(
		/^([IVXLCDM]+)\.\s+(?=\p{Script=Devanagari})/u,
		(label, roman: string) => {
			if (
				!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(roman)
			)
				return label;
			const values: Record<string, number> = {
				I: 1,
				V: 5,
				X: 10,
				L: 50,
				C: 100,
				D: 500,
				M: 1000,
			};
			let number = 0,
				previous = 0;
			for (const digit of [...roman].reverse()) {
				const value = values[digit]!;
				number += value < previous ? -value : value;
				previous = value;
			}
			return (
				number.toLocaleString("hi-IN-u-nu-deva", { useGrouping: false }) + "। "
			);
		},
	);
}
