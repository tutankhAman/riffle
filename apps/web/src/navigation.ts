import { readingRoomEnabled } from "./features";
import { nextOpening } from "./reader/opening";
import { flushSync } from "react-dom";
import { useSyncExternalStore, type MouseEvent } from "react";
import {
	isPrepared,
	type PreparedStory,
	type Story,
} from "@riffle/core/catalog";

type Route =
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
	hash: string,
	feed: readonly Story[],
	book: (id: string) => Story | undefined,
): Route {
	const [, page, id, raw, tail] = hash.split("/");
	const [extra, intent, ...invalid] = raw?.split("?") ?? [];
	if (!hash)
		return feed[0] ? { kind: "discover", story: feed[0] } : { kind: "missing" };
	if (page === "volume" && hash.startsWith("#/") && id && tail === undefined) {
		const story = book(id);
		const start = Number(extra);
		const noteId = intent?.match(/^note=([a-f0-9-]{36})$/)?.[1];
		if (
			story &&
			isPrepared(story) &&
			story.access === "complete" &&
			Number.isInteger(start) &&
			start >= 0 &&
			start < 50000 &&
			String(start) === extra &&
			!invalid.length &&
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
		hash.startsWith("#/") &&
		id &&
		/^[a-f0-9-]{36}$/.test(id) &&
		raw &&
		/^(edit|cards|listen|review|note-[a-f0-9-]{36}|idea-\d{1,2}|source-\d{1,2})$/.test(
			raw,
		) &&
		tail === undefined
	)
		return { kind: "imports", id, action: raw };
	if (raw !== extra) return { kind: "missing" };
	if (page === "source" && hash.startsWith("#/") && id && tail === undefined) {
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
	if (!hash.startsWith("#/") || extra !== undefined) return { kind: "missing" };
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
const isFeed = (hash: string) =>
	!hash || /^#\/(discover|mode)(\/|$)/.test(hash);
const isReader = (hash: string) => /^#\/(read|idea)\//.test(hash);

function navigate(event: Event) {
	const next = location.hash;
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
		if (/^#\/(read|idea|volume|book|source|mode)\//.test(next)) nextOpening();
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
		requested = rendered = location.hash;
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
export function useHash() {
	return useSyncExternalStore(subscribe, () => rendered ?? location.hash);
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
	event.preventDefault();
	if (location.hash === link.hash) return;
	history.replaceState(
		{ ...history.state, ...returnTo, focus: link.hash, scroll: window.scrollY },
		"",
	);
	history.pushState(
		{ riffle: true, mixed: history.state?.mixed },
		"",
		link.hash,
	);
	window.dispatchEvent(new Event("riffle-navigation"));
}
export function exploreImport(id: string) {
	history.pushState(
		{ riffle: true, privateSlot: id + ":0", myBooks: true },
		"",
		"#/discover",
	);
	window.dispatchEvent(new Event("riffle-navigation"));
}
export function changeCard(story: Story | undefined) {
	if (!story) return;
	history.replaceState(
		{ riffle: history.state?.riffle, mixed: history.state?.mixed },
		"",
		(location.hash.startsWith("#/mode/") ? "#/mode/" : "#/discover/") +
			story.id,
	);
	window.dispatchEvent(new Event("riffle-navigation"));
}
export function back() {
	if (history.state?.riffle) history.back();
	else location.replace("#/discover");
}
