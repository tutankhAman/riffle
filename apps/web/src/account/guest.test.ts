import { expect, test } from "bun:test";
import { empty } from "@riffle/core/library";
import type { Snapshot } from "@riffle/core/sync";
import { guestUnchanged } from "./guest";
const copy: Snapshot = {
	data: empty(),
	epoch: 0,
	revision: 0,
	positions: { ledger: { id: "mirror", paragraph: 3, at: 1000 } },
	modes: { ledger: { id: "bell", paragraph: 1, at: 1000 } },
};
const position = { id: "mirror", paragraph: 3 };
test("merge cleanup preserves guest edits made in another tab", () => {
	expect(
		guestUnchanged(copy, "reader:v1", { ...copy.data, saved: ["bell"] }),
	).toBe(false);
	expect(
		guestUnchanged(copy, "position:v1:ledger", { ...position, paragraph: 4 }),
	).toBe(false);
	expect(guestUnchanged(copy, "mode:v1:ledger", "mirror")).toBe(false);
});
test("merge cleanup recognizes unchanged storage and legacy defaults", () => {
	expect(guestUnchanged(copy, "reader:v1", undefined)).toBe(true);
	expect(guestUnchanged(copy, "position:v1:ledger", position)).toBe(true);
	expect(guestUnchanged(copy, "mode:v1:ledger", "bell")).toBe(true);
	expect(guestUnchanged(copy, "position:v1:missing", undefined)).toBe(true);
});
