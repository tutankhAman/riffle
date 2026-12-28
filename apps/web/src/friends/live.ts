import { useCallback, useEffect, useRef, useState } from "react";
import { account } from "../account/port";
import { showGuest } from "../library/session";
import { fromSnapshot } from "./model";
import type { Action, FriendsSnapshot, Journal } from "./types";

class FriendsError extends Error {
	constructor(readonly status: number) {
		super("Friends request failed");
	}
}

async function request<T>(
	owner: string,
	path: string,
	signal?: AbortSignal,
	action?: Action,
): Promise<T> {
	if (account?.owner !== owner) throw new FriendsError(403);
	const response = await fetch("/v1/me/friends" + path, {
		cache: "no-store",
		headers: {
			"x-riffle-owner": owner,
			...(action ? { "content-type": "application/json" } : {}),
		},
		...(signal ? { signal } : {}),
		...(action ? { method: "POST", body: JSON.stringify(action) } : {}),
	});
	if (account?.owner !== owner) throw new FriendsError(403);
	if (response.status === 401 || response.status === 403) await showGuest();
	if (!response.ok) throw new FriendsError(response.status);
	return response.json() as Promise<T>;
}

export function getFriends<T>(path: string, signal?: AbortSignal) {
	return request<T>(account?.owner ?? "", path, signal);
}

function journalPath() {
	return "?offsetMinutes=" + new Date().getTimezoneOffset();
}

type Listener = (owner: string, snapshot: FriendsSnapshot) => void;
const listeners = new Set<Listener>();
export function observeJournal(listener: Listener) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}
function publishJournal(owner: string, snapshot: FriendsSnapshot) {
	for (const listener of listeners) listener(owner, snapshot);
	return fromSnapshot(snapshot, owner);
}

export function useLiveJournal(owner: string) {
	const [journal, setJournal] = useState<Journal>();
	const [error, setError] = useState("");
	const current = useRef<AbortController | undefined>(undefined);
	const writing = useRef(false);
	const active = useRef(false);
	const refresh = useCallback(async () => {
		if (writing.current || current.current || document.hidden) return;
		const read = new AbortController();
		current.current = read;
		try {
			const snapshot = await request<FriendsSnapshot>(
				owner,
				journalPath(),
				read.signal,
			);
			if (read.signal.aborted) return;
			setJournal(publishJournal(owner, snapshot));
			setError("");
		} catch {
			if (!read.signal.aborted)
				setError(
					"Couldn’t refresh Friends. Check your connection and try again.",
				);
		} finally {
			if (current.current === read) current.current = undefined;
		}
	}, [owner]);
	useEffect(() => {
		active.current = true;
		void refresh();
		// Refresh on return from another app, and only poll while Friends is visible.
		const timer = window.setInterval(refresh, 30000);
		document.addEventListener("visibilitychange", refresh);
		window.addEventListener("focus", refresh);
		window.addEventListener("online", refresh);
		window.addEventListener("riffle-social-change", refresh);
		return () => {
			active.current = false;
			current.current?.abort();
			current.current = undefined;
			clearInterval(timer);
			document.removeEventListener("visibilitychange", refresh);
			window.removeEventListener("focus", refresh);
			window.removeEventListener("online", refresh);
			window.removeEventListener("riffle-social-change", refresh);
		};
	}, [refresh]);

	const dispatch = useCallback(
		async (action: Action) => {
			if (writing.current || !active.current || action.type === "reset")
				return false;
			writing.current = true;
			let stale = false;
			current.current?.abort();
			current.current = undefined;
			setError("");
			try {
				const snapshot = await request<FriendsSnapshot>(
					owner,
					journalPath(),
					undefined,
					action,
				);
				if (!active.current) return false;
				setJournal(publishJournal(owner, snapshot));
				return true;
			} catch (e) {
				stale = e instanceof FriendsError && [404, 409].includes(e.status);
				if (active.current)
					setError(
						stale
							? "That action is no longer available. Checking for updates…"
							: "Couldn’t confirm your change. Refresh Friends before trying again.",
					);
				return false;
			} finally {
				writing.current = false;
				if (stale && active.current) void refresh();
			}
		},
		[owner, refresh],
	);
	return { journal, dispatch, error, refresh };
}
