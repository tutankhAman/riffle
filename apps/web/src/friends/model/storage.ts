import { useSyncExternalStore } from "react";
import { z } from "zod";
import { type Action, type Journal, stampNames } from "../types";
import { apply, collect } from "./journal";
import { initial, invitee, me, readers } from "./sample";

const ids = z
	.array(
		z.enum(
			readers.filter((reader) => reader !== me).map((reader) => reader.id),
		),
	)
	.max(readers.length)
	.refine((list) => new Set(list).size === list.length);
const saved = z
	.object({
		todayMinutes: z.int().min(0).max(1440).default(0),
		earned: z.array(z.enum(stampNames)).max(stampNames.length).default([]),
		friends: ids,
		incoming: ids.refine((list) =>
			list.every((id) => initial.incoming.includes(id)),
		),
		outgoing: ids,
		blocked: ids,
		cheered: ids,
		reminded: ids,
		referred: z.array(z.literal(invitee.id)).max(1),
		goals: z.record(z.string(), z.int().min(1).max(7)),
		sharing: z.object({
			time: z.boolean(),
			books: z.boolean(),
			reminders: z.boolean(),
			leaderboard: z.boolean(),
		}),
	})
	.refine((journal) => {
		const roles = [
			...journal.friends,
			...journal.incoming,
			...journal.outgoing,
			...journal.blocked,
		];
		const linked = [
			...journal.cheered,
			...journal.reminded,
			...journal.referred,
			...Object.keys(journal.goals),
		];
		return (
			new Set(roles).size === roles.length &&
			linked.every((id) => journal.friends.includes(id))
		);
	});

export function restore(raw: string | null): Journal | undefined {
	if (raw === null) return initial;
	try {
		const journal = saved.safeParse(JSON.parse(raw)).data;
		return journal && collect(journal);
	} catch {
		return undefined;
	}
}

const key = "riffle:friends:preview:v1";
const listeners = new Set<() => void>();
let last: string | null = null;
let snapshot = { journal: initial, storageError: false };

function read() {
	try {
		const value = localStorage.getItem(key);
		if (value !== last) {
			last = value;
			const journal = restore(value);
			snapshot = { journal: journal ?? initial, storageError: !journal };
		}
	} catch {
		if (!snapshot.storageError) snapshot = { ...snapshot, storageError: true };
	}
	return snapshot;
}

function dispatch(action: Action) {
	const journal = apply(read().journal, action);
	try {
		const value = action.type === "reset" ? null : JSON.stringify(journal);
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
		last = value;
		snapshot = { journal, storageError: false };
	} catch {
		snapshot = { journal, storageError: true };
	}
	for (const notify of listeners) notify();
}

function subscribe(notify: () => void) {
	listeners.add(notify);
	function refresh(event: StorageEvent) {
		if (event.key === key || event.key === null) notify();
	}
	window.addEventListener("storage", refresh);
	return () => {
		listeners.delete(notify);
		window.removeEventListener("storage", refresh);
	};
}

export function useJournal() {
	return { ...useSyncExternalStore(subscribe, read), dispatch };
}
