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
