import { expect, test } from "bun:test";
import {
	bookLanguage,
	discoverLanguage,
	languageTag,
	narrationLocales,
} from "./languages";
import { defaults } from "./library";
import { tasteSchema } from "./librarySchema";
import { bookDetails } from "./imports";
test("Bulbul locales survive preference and import parsing, including Odia", () => {
	expect(narrationLocales).toHaveLength(11);
	for (const code of narrationLocales) {
		expect(bookLanguage(languageTag(code) + "-IN")).toBe(code);
		expect(bookDetails.shape.language.parse(code)).toBe(code);
		expect(
			discoverLanguage(
				tasteSchema.parse({ ...defaults(), discoverLocale: code }),
			),
		).toBe(code);
	}
	expect(bookLanguage("fr")).toBe("other");
	expect(discoverLanguage({ hindi: true })).toBe("hi");
});
