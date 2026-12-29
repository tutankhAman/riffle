import { expect, test } from "bun:test";
import { rotate } from "./rotation";

function book(id: string, count: number) {
	return Array.from({ length: count }, (_, i) => ({
		id: id + i,
		item: { id },
	}));
}

test("one large book retains its order and each card appears once", () => {
	const slots = Object.freeze(book("a", 45));
	expect(rotate(slots, new Set())).toEqual([...slots]);
	expect(rotate([], new Set())).toEqual([]);
});

test("gives each book a turn before taking another passage", () => {
	const slots = [...book("a", 2), ...book("b", 2), ...book("c", 2)];
	expect(rotate(slots, new Set()).map((s) => s.id)).toEqual([
		"a0",
		"b0",
		"c0",
		"a1",
		"b1",
		"c1",
	]);
});

test("spreads out a larger book when several short books are available", () => {
	const slots = [...book("a", 1), ...book("b", 4), ...book("c", 2)];
	expect(
		rotate(slots, new Set())
			.map((s) => s.item.id)
			.join(""),
	).toBe("babcbcb");
});

test("uses unseen cards first, rotating across the boundary to seen cards", () => {
	const slots = [...book("a", 2), ...book("b", 1)];
	expect(rotate(slots, new Set(["a0", "b0"])).map((s) => s.id)).toEqual([
		"a1",
		"b0",
		"a0",
	]);
	expect(rotate(slots, new Set(slots.map((s) => s.id)))).toEqual(
		rotate(slots, new Set()),
	);
});
