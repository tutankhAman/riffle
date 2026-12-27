// Bulbul v4 Flash TTS uses od-IN for Odia (unlike other Sarvam APIs).
export const narrationLanguages = {
	en: "English",
	hi: "Hindi",
	bn: "Bengali",
	ta: "Tamil",
	te: "Telugu",
	kn: "Kannada",
	ml: "Malayalam",
	mr: "Marathi",
	gu: "Gujarati",
	pa: "Punjabi",
	od: "Odia",
} as const;
export type NarrationLocale = keyof typeof narrationLanguages;
export const narrationLocales = Object.keys(
	narrationLanguages,
) as NarrationLocale[];
export function isNarrationLocale(value: string): value is NarrationLocale {
	return Object.hasOwn(narrationLanguages, value);
}

export function languageTag(locale: NarrationLocale) {
	return locale === "od" ? "or" : locale;
}
export function bookLanguage(tag: string) {
	const code = tag.trim().toLowerCase().split(/[-_]/)[0] ?? "";
	return code === "or" ? "od" : isNarrationLocale(code) ? code : "other";
}
export function discoverLanguage(taste: {
	hindi: boolean;
	discoverLocale?: NarrationLocale | undefined;
	narrationLocale?: NarrationLocale | undefined;
}): NarrationLocale {
	return (
		taste.narrationLocale ?? taste.discoverLocale ?? (taste.hindi ? "hi" : "en")
	);
}

// Keep older clients and stored preferences in sync with the common default.
export function languagePreference(code: NarrationLocale) {
	return {
		discoverLocale: code,
		narrationLocale: code,
		hindi: code === "hi",
		narrateHindi: code === "hi",
	};
}
