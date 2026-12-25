import { account } from "../account/port";
import { get } from "idb-keyval";
import { bookOrder, type Story } from "@riffle/core/catalog";

export type Position = { id: string; paragraph: number };
import { db, scope, persistValue } from "../library/storage";
const positionKey = (story: Story) => scope("position:v1:" + story.bookId);

export function validPosition(story: Story, value: unknown): value is Position {
	if (
		!value ||
		typeof value !== "object" ||
		!("id" in value) ||
		!("paragraph" in value)
	)
		return false;
	const item = bookOrder(story).find((chapter) => chapter.id === value.id);
	return (
		!!item &&
		typeof value.paragraph === "number" &&
		Number.isInteger(value.paragraph) &&
		value.paragraph > 0 &&
		value.paragraph <= item.passage.en.length
	);
}
export async function rememberMode(story: Story) {
	if (account) return account.position(story);
	return persistValue("mode:v1:" + story.bookId, story.id);
}
export async function resumeMode(story: Story) {
	const id = account
		? account.snapshot.modes[story.bookId]?.id
		: await get<unknown>(scope("mode:v1:" + story.bookId), db);
	return bookOrder(story).find((item) => item.id === id);
}
export async function resume(story: Story) {
	const value = account
		? account.snapshot.positions[story.bookId]
		: await get<unknown>(positionKey(story), db);
	return validPosition(story, value) ? value : undefined;
}
export async function remember(story: Story, paragraph: number) {
	if (account) return account.position(story, paragraph);
	return persistValue("position:v1:" + story.bookId, {
		id: story.id,
		paragraph,
	});
}
export function report(story: Story, paragraph: number, reason: string) {
	if (account) return account.report(story, paragraph, reason);
	return persistValue("mismatch:v1:" + story.id + ":" + paragraph, {
		book: story.bookId,
		idea: story.id,
		paragraph,
		reason,
		created: Date.now(),
	});
}
