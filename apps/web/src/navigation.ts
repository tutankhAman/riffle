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
			intent?: "listen" | "resume" | undefined;
	  }
	| { kind: "imports"; id: string | undefined }
	| { kind: "discover" | "book" | "read" | "mode"; story: Story }
	| { kind: "source"; story: Story; paragraph: number }
	| {
			kind:
				| "onboarding"
				| "preferences"
				| "library"
				| "room"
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
		if (
			story &&
			isPrepared(story) &&
			story.access === "complete" &&
			Number.isInteger(start) &&
			start >= 0 &&
			start < 50000 &&
			String(start) === extra &&
			!invalid.length &&
			(intent === undefined || intent === "resume" || intent === "listen")
		)
			return { kind: "volume", story, start, intent };
		return { kind: "missing" };
	}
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
		case "library":
		case "profile":
		case "onboarding":
		case "preferences":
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

function subscribe(update: () => void) {
	window.addEventListener("popstate", update);
	window.addEventListener("hashchange", update);
	window.addEventListener("riffle-navigation", update);
	return () => {
		window.removeEventListener("popstate", update);
		window.removeEventListener("hashchange", update);
		window.removeEventListener("riffle-navigation", update);
	};
}
export function useHash() {
	return useSyncExternalStore(subscribe, () => location.hash);
}
export function openLink(event: MouseEvent<HTMLAnchorElement>) {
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
		{ ...history.state, focus: link.hash, scroll: window.scrollY },
		"",
	);
	history.pushState(
		{ riffle: true, mixed: history.state?.mixed },
		"",
		link.hash,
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
