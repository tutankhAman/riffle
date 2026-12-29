import { expect, test } from "bun:test";
import { languageTag, narrationLocales } from "@riffle/core/languages";
import { recognize } from "./browserSpeech";
import { conversationCopy } from "./conversationCopy";
import { dictationCopy } from "./dictationCopy";

test("conversation and microphone messages are translated in every preference language", () => {
	for (const locale of narrationLocales) {
		for (const copy of [dictationCopy, conversationCopy]) {
			for (const value of Object.values(copy[locale])) {
				expect(value.trim()).not.toBe("");
				if (locale !== "en")
					expect(Object.values(copy.en)).not.toContain(value);
			}
		}
		expect(conversationCopy[locale].privacy).toContain("Sarvam");
		expect(conversationCopy[locale].privacy).toContain("Riffle");
		expect(dictationCopy[locale].sarvam).toContain("Sarvam");
	}
});

test("browser speech uses the selected language and returns localizable errors", () => {
	for (const locale of narrationLocales) {
		const errors: string[] = [];
		class Recognition {
			lang = "";
			continuous = false;
			interimResults = false;
			onerror: ((event: { error: string }) => void) | null = null;
			onresult = null;
			onend = null;
			start() {
				expect(this.lang).toBe(languageTag(locale) + "-IN");
				this.onerror?.({ error: "not-allowed" });
			}
			stop() {}
			abort() {}
		}
		const session = recognize(
			Recognition,
			locale,
			() => {},
			() => {},
			(key) => errors.push(dictationCopy[locale][key]),
		);
		session.start();
		session.cancel();
		expect(errors).toEqual([dictationCopy[locale].blocked]);
	}
});
