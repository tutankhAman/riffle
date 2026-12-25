import { expect, test } from "bun:test";
import { createCatalog } from "./fixtures/catalog";
import { clearHistory, empty, metrics, rank, record, summary } from "./library";

const catalog = createCatalog();
function story(id: string) {
	const item = catalog.book(id);
	if (!item) throw new Error("Unknown fixture");
	return item;
}
const bell = story("bell");
test("a skip only discovers, no prefetch is counted and reset preserves explicit lists", () => {
	const data = empty();
	expect(summary(data, [], new Date())).toEqual({ ms: 0, streak: 0, dna: [] });
	data.likes.push("ledger");
	data.saved.push("bell");
	const skipped = record(data, bell, { kind: "skip" }, 1000);
	expect(Object.keys(skipped.history)).toEqual(["ledger"]);
	expect(metrics(bell, skipped.history.ledger).units).toBe(0);
	const other = record(skipped, story("tide"), { kind: "visit" }, 1100);
	const cleared = clearHistory(other, "ledger");
	expect(Object.keys(cleared.history)).toEqual(["tide"]);
	expect(clearHistory(cleared)).toEqual(data);
});
test("partial and retold texts never yield a whole-book percentage", () => {
	for (const item of [story("tide"), story("crow")]) {
		const data = record(
			empty(),
			item,
			{ kind: "exposure", ms: 1200, blocks: [0, 1, 2], context: true },
			1400,
		);
		const result = metrics(item, data.history[item.bookId]);
		expect(result.sourcePercent).toBeNull();
		expect(result.ideasPercent).toBe(100);
		if (item.id === "crow") expect(result.units).toBe(0);
	}
});
test("source dwell splits across genres without multiplying reading time", () => {
	const now = new Date();
	const data = record(
		empty(),
		bell,
		{ kind: "exposure", ms: 1200, blocks: [0], context: false },
		now.getTime(),
	);
	const result = summary(data, [bell], now);
	expect(result.ms).toBe(1200);
	expect(result.streak).toBe(1);
	expect(result.dna.map((row) => row.percent)).toEqual([50, 50]);
	expect(metrics(bell, data.history.ledger).count).toBe(0);
});
test("genres and calibration reorder without liking a book", () => {
	const data = empty();
	data.taste.genres.push("Psychology");
	expect(rank(catalog.feed(), data.taste, [])[0]?.bookId).toBe("power");
	data.taste.samples.push("bell");
	expect(rank(catalog.feed(), data.taste, [])[0]?.id).toBe("bell");
	expect(data.likes).toEqual([]);
});
