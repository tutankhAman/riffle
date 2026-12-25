import { useSyncExternalStore, type MouseEvent } from "react";
import type { Story } from "./fixtures/catalog";

type Route =
	| { kind: "discover" | "book" | "read"; story: Story }
	| { kind: "preferences" | "library" | "profile" | "missing" };

export function parseRoute(
	hash: string,
	feed: readonly Story[],
	book: (id: string) => Story | undefined,
): Route {
	const [, page, id, extra] = hash.split("/");
	if (!hash)
		return feed[0] ? { kind: "discover", story: feed[0] } : { kind: "missing" };
	if (!hash.startsWith("#/") || extra !== undefined) return { kind: "missing" };
	switch (page) {
		case "library":
		case "profile":
		case "preferences":
			return id === undefined ? { kind: page } : { kind: "missing" };
		case "discover":
		case "book":
		case "read": {
			const story =
				id === undefined && page === "discover" ? feed[0] : book(id ?? "");
			return story ? { kind: page, story } : { kind: "missing" };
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
export function openLink(event: MouseEvent) {
	if (
		event.defaultPrevented ||
		event.ctrlKey ||
		event.metaKey ||
		event.altKey ||
		event.shiftKey ||
		event.button !== 0
	)
		return;
	const link =
		event.target instanceof Element
			? event.target.closest('a[href^="#/"]')
			: null;
	if (!(link instanceof HTMLAnchorElement)) return;
	event.preventDefault();
	if (location.hash === link.hash) return;
	history.replaceState(
		{ ...history.state, focus: link.hash, scroll: window.scrollY },
		"",
	);
	history.pushState({ riffle: true }, "", link.hash);
	window.dispatchEvent(new Event("riffle-navigation"));
}
export function changeCard(story: Story | undefined) {
	if (!story) return;
	history.replaceState(
		{ riffle: history.state?.riffle },
		"",
		"#/discover/" + story.id,
	);
	window.dispatchEvent(new Event("riffle-navigation"));
}
export function back() {
	if (history.state?.riffle) history.back();
	else location.replace("#/discover");
}
