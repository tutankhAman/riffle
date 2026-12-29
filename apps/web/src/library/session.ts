import { account, bind, type AccountPort } from "../account/port";
import { useSyncExternalStore } from "react";
import { get, set } from "idb-keyval";
import {
	db,
	load,
	persist,
	persistRemoval,
	onGuestReset,
	scope,
	selectIdentity,
	type Identity,
} from "./storage";
import {
	clearHistory,
	empty,
	record,
	type Activity,
	type ReaderData,
} from "@riffle/core/library";
import type { Story } from "@riffle/core/catalog";

type State = {
	data: ReaderData;
	owner: Identity | "account";
	error: boolean;
	sync?: string;
};
let state: State = { data: empty(), owner: "guest", error: false };
const listeners = new Set<() => void>();
function publish(next: State) {
	state = next;
	for (const notify of listeners) notify();
}
function failed() {
	publish({ ...state, error: true });
}
function subscribe(notify: () => void) {
	listeners.add(notify);
	return () => {
		listeners.delete(notify);
	};
}
export function useSession() {
	return useSyncExternalStore(subscribe, () => state);
}
export function showAccount(value: AccountPort, sync = "") {
	bind(value);
	publish({ owner: "account", error: false, data: value.snapshot.data, sync });
}
export async function showGuest() {
	const previous = account;
	let data: ReaderData;
	let error = false;
	try {
		data = await load("guest");
	} catch {
		data = empty();
		error = true;
	}
	if (account !== previous) return;
	bind(undefined);
	selectIdentity("guest");
	publish({ owner: "guest", error, data });
}
onGuestReset(() => {
	if (state.owner !== "guest") return;
	// Leave any open passage before its dwell timer can create new activity.
	history.replaceState(null, "", "/profile");
	window.dispatchEvent(new Event("riffle-navigation"));
	void showGuest();
});
export function currentData() {
	return state.data;
}
export async function initialize() {
	try {
		publish({ ...state, data: await load("guest") });
	} catch {
		failed();
	}
}
// A guest write or the account's offline queue must commit before we confirm a save.
let guestWrite = Promise.resolve(true);
export function localWrites() {
	return account
		? (account.localWrites?.() ?? Promise.resolve(false))
		: guestWrite;
}
export function update(change: (current: ReaderData) => ReaderData) {
	const data = change(state.data);
	if (data === state.data) return false;
	if (account) {
		account.change(state.data, data);
		return true;
	}
	publish({ ...state, data });
	guestWrite = persist(data).then(
		() => true,
		() => {
			failed();
			return false;
		},
	);
	return true;
}
export function activity(story: Story, event: Activity) {
	if (account) return account.activity(story, event);
	update((current) => record(current, story, event, Date.now()));
}
export async function erase(bookId?: string) {
	if (account) {
		try {
			await account.erase(bookId);
			return true;
		} catch {
			failed();
			return false;
		}
	}
	const ids = bookId ? [bookId] : Object.keys(state.data.history);
	const data = clearHistory(state.data, bookId);
	try {
		await persistRemoval(data, ids);
		publish({ ...state, data });
		return true;
	} catch {
		failed();
		return false;
	}
}
export type MergeChoice = "separate" | "guest" | "preview";
export async function switchReader(
	owner: Identity,
	choice: MergeChoice = "separate",
) {
	try {
		let target = await load(owner);
		if (owner === "preview" && choice !== "separate") {
			const guest = state.data;
			const guestWins = choice === "guest";
			const history = guestWins
				? { ...target.history, ...guest.history }
				: { ...guest.history, ...target.history };
			for (const id of Object.keys(guest.history)) {
				const left = guest.history[id],
					right = target.history[id];
				if (!left || !right) continue;
				const days = { ...right.days };
				for (const [day, ms] of Object.entries(left.days))
					days[day] = Math.max(days[day] ?? 0, ms);
				history[id] = {
					...(guestWins ? left : right),
					days,
					seen: [...new Set([...left.seen, ...right.seen])],
					attempts: guestWins
						? { ...right.attempts, ...left.attempts }
						: { ...left.attempts, ...right.attempts },
					finished: { ...left.finished, ...right.finished },
					completed: left.completed ?? right.completed,
				};
			}
			target = {
				history,
				taste: guestWins ? guest.taste : target.taste,
				likes: [...new Set([...guest.likes, ...target.likes])],
				ideaLikes: [
					...new Set([...(guest.ideaLikes ?? []), ...(target.ideaLikes ?? [])]),
				],
				saved: [...new Set([...guest.saved, ...target.saved])],
			};
			const keys = Object.keys(guest.history).flatMap((id) => [
				"mode:v1:" + id,
				"position:v1:" + id,
			]);
			for (const key of keys) {
				const value = await get<unknown>(key, db);
				const dest = scope(key, owner);
				if (
					value !== undefined &&
					(guestWins || (await get(dest, db)) === undefined)
				)
					await set(dest, value, db);
			}
			await persist(target, owner);
			await persistRemoval(empty(), Object.keys(guest.history), "guest");
		}
		selectIdentity(owner);
		publish({ owner, data: target, error: false });
	} catch {
		failed();
	}
}
