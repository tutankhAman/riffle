import { expect, test } from "bun:test";
import { allStories } from "@riffle/core/catalog";
import { narrationLocales } from "@riffle/core/languages";
import { clearHistory, empty, record } from "@riffle/core/library";
import { schema } from "@riffle/core/librarySchema";
import {
	assess,
	complete,
	due,
	matchesReference,
	sampleRecall,
	statistics,
} from "./model";

const [crow] = allStories;
if (!crow) throw new Error("Missing fixture");
const read = record(
	empty(),
	crow,
	{ kind: "exposure", context: true, blocks: [0, 1, 2], ms: 5000 },
	1000,
);
test("only explored ideas become due, once, and erasure removes attempts", () => {
	expect(
		due(record(empty(), crow, { kind: "visit" }, 1), 50000),
	).toBeUndefined();
	expect(due(read, 30999)).toBeUndefined();
	expect(due(read, 31000)).toBe(crow);
	const done = complete(read, crow, "success", 32000);
	expect(due(done, 99000)).toBeUndefined();
	expect(complete(done, crow, "skip", 99000)).toBe(done);
	expect(statistics(schema.parse(done)).assessed).toBe(1);
	expect(clearHistory(done)).toEqual(empty());
});
test("incorrect feedback is persisted as an unsuccessful assessed attempt", () => {
	const data = complete(read, crow, "incorrect", 32000);
	expect(data.history[crow.bookId]?.attempts[crow.id]).toEqual({
		outcome: "partial",
		incorrect: true,
		delay: 31000,
	});
});

test("uncertain answers and skips are separate from assessed attempts", () => {
	for (const outcome of [
		"skip",
		"uncertain",
		"incorrect",
		"partial",
		"success",
	] as const) {
		const result = statistics(
			schema.parse(complete(read, crow, outcome, 86402000)),
		);
		expect(result.assessed).toBe(
			["incorrect", "partial", "success"].includes(outcome) ? 1 : 0,
		);
		expect(result.groups[1]?.success).toBe(outcome === "success" ? 1 : 0);
	}
});
test("fixture recognizes bilingual answers and abstains on unfamiliar wording", () => {
	expect(assess(crow, "stones raised the water")).toBe("success");
	expect(assess(crow, "कंकड़ डालने से पानी ऊपर आया")).toBe("success");
	expect(assess(crow, "pebbles")).toBe("partial");
	expect(assess(crow, "no idea")).toBe("uncertain");
});
test("all sample cards have localized questions, feedback and answer checks", () => {
	for (const story of allStories) {
		const english = sampleRecall(story.id, "en");
		for (const locale of narrationLocales) {
			const copy = sampleRecall(story.id, locale);
			if (!copy) throw new Error(`Missing sample: ${story.id} ${locale}`);
			for (const field of ["question", "captured", "missing"] as const) {
				expect(copy[field].trim()).not.toBe("");
				if (locale !== "en") expect(copy[field]).not.toBe(english?.[field]);
			}
			expect(assess(story, copy.captured)).toBe("partial");
			expect(assess(story, `${copy.captured} ${copy.missing}`)).toBe("success");
		}
	}
	expect(sampleRecall("not-a-sample", "ta")).toBeUndefined();
});

test("sample assessment handles readers’ own words across scripts", () => {
	expect(assess(crow, "கல் போட்டதும் தண்ணீர் மேலே வந்தது")).toBe("success");
	expect(assess(crow, "কাক পাথর ফেলেছিল")).toBe("partial");
	expect(assess(crow, "ମୁଁ ଜାଣିନି")).toBe("uncertain");
});

test("a pending question cannot restore cleared history", () => {
	const cleared = clearHistory(read);
	expect(complete(cleared, crow, "success", 32000)).toBe(cleared);
	expect(statistics(cleared).assessed).toBe(0);
});
test("pre-recall records default to no attempts and English narration", () => {
	const stored = JSON.parse(JSON.stringify(read));
	delete stored.history.crow.attempts;
	delete stored.taste.narrateHindi;
	expect(schema.parse(stored)).toEqual(read);
});

test("an exact reference match tolerates casing and spacing but preserves meaning", () => {
	const reference = "Marcus began correcting his own conduct.";
	expect(
		matchesReference(" MARCUS  began correcting\nhis own conduct ", reference),
	).toBe(true);
	expect(
		matchesReference(
			"Marcus never began correcting his own conduct.",
			reference,
		),
	).toBe(false);
	expect(matchesReference("1.5", "15")).toBe(false);
	expect(matchesReference("-", "")).toBe(false);
});

test("review intervals adapt to the latest outcome and never drift from the read timestamp", () => {
	const missed = complete(read, crow, "incorrect", 32000);
	expect(due(missed, 631999)).toBeUndefined();
	expect(due(missed, 632000)).toBe(crow);
	const partial = complete(missed, crow, "partial", 632000);
	const tomorrow = 632000 + 86400000;
	expect(due(partial, tomorrow - 1)).toBeUndefined();
	expect(due(partial, tomorrow)).toBe(crow);
	const success = complete(partial, crow, "success", tomorrow);
	expect(due(success, tomorrow + 6 * 86400000)).toBeUndefined();
	expect(due(success, tomorrow + 7 * 86400000)).toBe(crow);
	expect(
		due(complete(partial, crow, "skip", tomorrow), Number.MAX_SAFE_INTEGER),
	).toBeUndefined();
});
