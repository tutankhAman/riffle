import { expect, test } from "bun:test";
import { createCatalog } from "@riffle/core/catalog";
import { empty, record } from "@riffle/core/library";
import { calendar, duration, startOf } from "./calendar";

test("weeks start on Monday and can span years", () => {
	const week = calendar(new Date(2027, 0, 3), "Week", empty(), []);
	expect(week.days[0]?.key).toBe("2026-12-28");
	expect(week.days[6]?.key).toBe("2027-1-3");
	expect(startOf(new Date(2027, 0, 31), "Month", 1)).toEqual(
		new Date(2027, 1, 1),
	);
});
test("leap day counts both books once and excludes the next month", () => {
	const books = createCatalog()
		.feed()
		.filter((b) => b.id === "bell" || b.id === "tide");
	let data = empty();
	for (const book of books) {
		for (const day of ["2024-2-29", "2024-3-1"]) {
			data = record(
				data,
				book,
				{ kind: "exposure", day, blocks: [0], ms: 90000, context: false },
				100,
			);
		}
	}
	const date = new Date(2024, 1, 1);
	const month = calendar(date, "Month", data, books);
	expect(month.days).toHaveLength(29);
	expect(month.active).toBe(1);
	expect(month.days[28]?.readings).toHaveLength(2);
	expect(duration(month.ms)).toBe("3 min");
	const year = calendar(date, "Year", data, books);
	expect(year.days).toHaveLength(366);
	expect(year.active).toBe(2);
	expect(duration(year.ms)).toBe("6 min");
});
