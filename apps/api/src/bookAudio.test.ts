import { expect, test } from "bun:test";
import { speechSegments } from "./bookAudio";

test("a paragraph starts promptly, then favors longer complete sentences", () => {
	const first =
		"The clock struck twelve, and suddenly all the birds in the trees fell silent.";
	const rest =
		" No one knew what to make of this, except perhaps the old watchmaker.";
	const parts = speechSegments(first + rest.repeat(6));
	expect(parts).toEqual([first, rest.repeat(6).trim()]);
});

test("a speaker keeps their punctuation, honorifics, and short quoted exchanges", () => {
	const start = "It was rather late to go to the market, but ";
	const line =
		"“What? Really!” cried Mr. Bennet as Dr. James paid £3.75 for the parcel.";
	const parts = speechSegments(
		start + line + " Then the two men turned and left the shop.".repeat(12),
	);
	expect(parts[0]).toBe(start + line);
});

test("a long opening uses a clause boundary before the first long sentence ends", () => {
	const clause =
		"Alice was beginning to get very tired of sitting by her sister on the bank,";
	const text = clause + " and of having nothing to do".repeat(8) + ".";
	expect(speechSegments(text)[0]).toBe(clause);
});

test("long passages cannot drop, repeat, or split words and Unicode graphemes", () => {
	const line = "they 🚂 raced towards the station हाथ में हाथ लिए। ";
	const text = line.repeat(55).trim();
	const parts = speechSegments(text);
	expect(parts.join(" ")).toBe(text);
	expect(parts.every((part) => part && part.length <= 450)).toBe(true);
	const single = "🌻".repeat(500);
	const flowers = speechSegments(single);
	expect(flowers.join("")).toBe(single);
	expect(
		flowers.every((part) => /^🌻+$/u.test(part) && part.length <= 450),
	).toBe(true);
	expect(speechSegments("   ")).toEqual([]);
});

import { readerText } from "./translatedSpeech";
import { spokenPhrases } from "@riffle/core/speechSegments";
test("Hindi audio covers the exact cached translation, including repeated phrases", () => {
	const text =
		"III. मैंने अपने दादा से सरल और विनम्र रहना सीखा। मैंने अपने दादा से सरल और विनम्र रहना सीखा। " +
		"क्रोध और आवेश से दूर रहना सीखा। ".repeat(9).trim();
	expect(readerText(text, "hi")).toStartWith("३। मैंने");
	expect(readerText("IV. ज्ञान", "hi")).toBe("४। ज्ञान");
	const phrases = spokenPhrases(text);
	expect(phrases.length).toBeGreaterThan(2);
	expect(phrases.map((p) => p.text).join(" ")).toBe(text);
	expect(phrases[0]!.text).toStartWith("III. मैंने");
	for (const p of phrases)
		expect(text.slice(p.offset, p.offset + p.text.length)).toBe(p.text);
});
