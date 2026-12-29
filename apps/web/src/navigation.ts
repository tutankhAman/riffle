import { friendsDemo, friendsEnabled, readingRoomEnabled } from "./features";
import { nextOpening } from "./reader/opening";
import { flushSync } from "react-dom";
import { useSyncExternalStore, type MouseEvent } from "react";
import {
	isPrepared,
	type PreparedStory,
	type Story,
} from "@riffle/core/catalog";

const publicId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export type FriendsRoute =
	| { kind: "friends"; section: "join"; token?: string }
	| { kind: "friends"; section: "reader" | "streak"; id: string }
	| {
			kind: "friends";
			section:
				| "overview"
				| "people"
				| "leaderboard"
				| "achievements"
				| "invite";
	  };

type Route =
	| FriendsRoute
	| {
			kind: "volume";
			story: PreparedStory;
			start: number;
			noteId?: string;
			intent?: "listen" | "resume" | undefined;
	  }
	| { kind: "library"; selected?: string }
	| { kind: "imports"; id: string | undefined; action?: string }
	| { kind: "discover" | "book" | "read" | "mode"; story: Story }
	| { kind: "source"; story: Story; paragraph: number }
	| {
			kind:
				| "onboarding"
				| "for-you"
				| "stats"
				| "room"
				| "login"
				| "profile"
				| "missing";
	  };

export function parseRoute(
	path: string,
	feed: readonly Story[],
	book: (id: string) => Story | undefined,
): Route {
	const queryStart = path.indexOf("?");
	const pathname = queryStart < 0 ? path : path.slice(0, queryStart);
	const [, page, id, extra, tail] = pathname.split("/");
	if (!path || pathname === "/")
		return feed[0] ? { kind: "discover", story: feed[0] } : { kind: "missing" };
	if (!path.startsWith("/")) return { kind: "missing" };
	if (friendsEnabled && page === "friends" && tail === undefined) {
		if (
			(id === "reader" || id === "streak") &&
			extra &&
			(extra === "you" ||
				publicId.test(extra) ||
				(friendsDemo && /^[a-z]{1,32}$/.test(extra)))
		)
			return { kind: page, section: id, id: extra };
		if (id === "join" && extra) {
			if (friendsDemo && extra === "sam") return { kind: page, section: id };
			if (!friendsDemo && publicId.test(extra))
				return { kind: page, section: id, token: extra };
		}
		if (extra === undefined) {
			if (id === undefined) return { kind: page, section: "overview" };
			if (
				id === "people" ||
				id === "leaderboard" ||
				id === "achievements" ||
				id === "invite"
			)
				return { kind: page, section: id };
		}
		return { kind: "missing" };
	}
	if (page === "volume" && id && tail === undefined) {
		const story = book(id);
		const start = Number(extra);
		const params = new URLSearchParams(
			queryStart < 0 ? "" : path.slice(queryStart),
		);
		const actions = [...params.keys()].filter(
			(key) => key === "listen" || key === "resume" || key === "note",
		);
		const intent = actions[0];
		const noteId =
			intent === "note"
				? params.get("note")?.match(/^([a-f0-9-]{36})$/)?.[1]
				: undefined;
		if (
			story &&
			isPrepared(story) &&
			story.access === "complete" &&
			Number.isInteger(start) &&
			start >= 0 &&
			start < 50000 &&
			String(start) === extra &&
			actions.length <= 1 &&
			((intent !== "listen" && intent !== "resume") ||
				params.get(intent) === "") &&
			(intent === undefined ||
				intent === "resume" ||
				intent === "listen" ||
				noteId)
		)
			return noteId
				? { kind: "volume", story, start, noteId }
				: {
						kind: "volume",
						story,
						start,
						intent:
							intent === "listen" || intent === "resume" ? intent : undefined,
					};
		return { kind: "missing" };
	}
	if (
		page === "imports" &&
		id &&
		/^[a-f0-9-]{36}$/.test(id) &&
		extra &&
		/^(edit|cards|listen|review|note-[a-f0-9-]{36}|idea-\d{1,2}|source-\d{1,2})$/.test(
			extra,
		) &&
		tail === undefined
	)
		return { kind: "imports", id, action: extra };

	if (page === "source" && id && tail === undefined) {
		const story = book(id);
		const paragraph = Number(extra);
		if (
			story &&
			story.credit === "Original" &&
			Number.isInteger(paragraph) &&
			String(paragraph) === extra &&
			paragraph > 0 &&
			paragraph <= story.passage.en.length
		)
			return { kind: "source", story, paragraph };
		return { kind: "missing" };
	}
	if (extra !== undefined) return { kind: "missing" };
	switch (page) {
		case "imports":
			return id === undefined || /^[a-f0-9-]{36}$/.test(id)
				? { kind: page, id }
				: { kind: "missing" };
		case "room":
			return readingRoomEnabled && id === undefined
				? { kind: page }
				: { kind: "missing" };
		case "library":
			return !id
				? { kind: page }
				: /^[a-f0-9-]{36}$/.test(id)
					? { kind: page, selected: id }
					: { kind: "missing" };
		case "preferences":
			return id === undefined ? { kind: "profile" } : { kind: "missing" };
		case "login":
			return id === undefined || id === "signup"
				? { kind: page }
				: { kind: "missing" };
		case "profile":
		case "onboarding":
		case "for-you":
		case "stats":
			return id === undefined ? { kind: page } : { kind: "missing" };
		case "discover":
		case "mode":
		case "book":
		case "idea":
		case "read": {
			const story =
				id === undefined && page === "discover" ? feed[0] : book(id ?? "");
			return story && (page !== "discover" || feed.includes(story))
				? { kind: page === "idea" ? "read" : page, story }
				: { kind: "missing" };
		}
		default:
			return { kind: "missing" };
	}
}

// The feed and shell subscribe separately. Commit them together so a route
// change produces one pair of snapshots, even while the edition is loading.
const listeners = new Set<() => void>();
let rendered: string | undefined;
let requested: string | undefined;
let transition: ViewTransition | undefined;
const isFeed = (path: string) =>
	!path ||
	path === "/" ||
	path.startsWith("/?") ||
	/^\/(discover|mode)(\/|\?|$)/.test(path);
const isReader = (path: string) => /^\/(read|idea)\//.test(path);

function currentPath() {
	return location.pathname + location.search;
}

// Convert previous bookmarks in place so Back never returns to the redirect.
// Only accept app paths, never network URLs, API paths or dot segments.
export function upgradeBookmark() {
	const fragment = location.hash.slice(1);
	if (
		!/^\/(discover|mode|library|book|idea|read|volume|source|imports|profile|preferences|stats|for-you|friends|onboarding|room|login)(?:\/[\w-]+)*\/?(?:\?[^#]*)?$/.test(
			fragment,
		)
	)
		return;
	const destination = new URL(fragment, location.origin);
	// Merge older preview links without reserializing bare ?listen or ?resume.
	const params = new URLSearchParams(location.search);
	for (const key of destination.searchParams.keys()) params.delete(key);
	if (params.size)
		destination.search += (destination.search ? "&" : "?") + params.toString();
	history.replaceState(history.state, "", destination);
}

export function goTo(path: string, replace = false) {
	if (currentPath() === path) return;
	if (replace) history.replaceState(history.state, "", path);
	else
		history.pushState({ riffle: true, mixed: history.state?.mixed }, "", path);
	window.dispatchEvent(new Event("riffle-navigation"));
}

function navigate(event: Event) {
	upgradeBookmark();
	const next = currentPath();
	if (requested === next) return;
	requested = next;
	transition?.skipTransition();
	const previous = rendered ?? "";
	const direction =
		isFeed(previous) && isReader(next)
			? "open"
			: isReader(previous) && isFeed(next)
				? "back"
				: undefined;
	function commit() {
		if (next !== requested) return;
		if (/^\/(read|idea|volume|book|source|mode)\//.test(next)) nextOpening();
		rendered = next;
		for (const notify of listeners) notify();
	}
	if (
		!direction ||
		!document.startViewTransition ||
		document.hidden ||
		matchMedia("(prefers-reduced-motion: reduce)").matches ||
		("hasUAVisualTransition" in event && event.hasUAVisualTransition)
	) {
		commit();
		return;
	}
	document.documentElement.dataset.readerPush = direction;
	const push = document.startViewTransition(() => flushSync(commit));
	transition = push;
	// Fast Back/Forward gestures can skip a snapshot before it is ready.
	void push.ready.catch(() => {});
	void push.finished.finally(() => {
		if (transition !== push) return;
		transition = undefined;
		delete document.documentElement.dataset.readerPush;
	});
}

const navigationEvents = ["popstate", "hashchange", "riffle-navigation"];
function subscribe(update: () => void) {
	if (!listeners.size) {
		requested = rendered = currentPath();
		for (const name of navigationEvents)
			window.addEventListener(name, navigate);
	}
	listeners.add(update);
	return () => {
		listeners.delete(update);
		if (listeners.size) return;
		for (const name of navigationEvents)
			window.removeEventListener(name, navigate);
		requested = rendered = undefined;
	};
}
export function useRoutePath() {
	return useSyncExternalStore(subscribe, () => rendered ?? currentPath());
}
export function openLink(
	event: MouseEvent<HTMLAnchorElement>,
	returnTo?: { privateSlot: string; myBooks: boolean },
) {
	if (
		event.defaultPrevented ||
		event.ctrlKey ||
		event.metaKey ||
		event.altKey ||
		event.shiftKey ||
		event.button !== 0
	)
		return;
	const link = event.currentTarget;
	if (
		link.origin !== location.origin ||
		link.target ||
		link.hasAttribute("download")
	)
		return;
	const destination = link.pathname + link.search;
	event.preventDefault();
	if (currentPath() === destination) return;
	history.replaceState(
		{
			...history.state,
			...returnTo,
			focus: link.dataset.returnFocus ?? destination,
			scroll: window.scrollY,
		},
		"",
	);
	goTo(destination);
}
export function exploreImport(id: string, number = 0) {
	history.pushState(
		{ riffle: true, privateSlot: id + ":" + number, myBooks: true },
		"",
		"/discover",
	);
	window.dispatchEvent(new Event("riffle-navigation"));
}
export function changeCard(story: Story | undefined) {
	if (!story) return;
	history.replaceState(
		{ riffle: history.state?.riffle, mixed: history.state?.mixed },
		"",
		(currentPath().startsWith("/mode/") ? "/mode/" : "/discover/") + story.id,
	);
	window.dispatchEvent(new Event("riffle-navigation"));
}
export function back() {
	if (history.state?.riffle) history.back();
	else goTo("/discover", true);
}
