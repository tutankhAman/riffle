import { useState, useEffect } from "react";
import { createCatalog, type Story } from "@riffle/core/catalog";

const pageSize = 4;
const fixtureSelection = createCatalog().feed().slice(pageSize);
async function loadPage(signal: AbortSignal, remaining: readonly Story[]) {
	const response = await fetch("/fixtures/next.json", { signal });
	if (!response.ok) throw new Error("Page unavailable");
	const ids: unknown = await response.json();
	if (
		!Array.isArray(ids) ||
		ids.length !== remaining.length ||
		remaining.some((item, i) => ids[i] !== item.id)
	)
		throw new Error("Unexpected fixture page");
}

// Keep the first page and direct links usable while the next selection loads.
export function useFeed(stories: readonly Story[], index: number) {
	const [state, setState] = useState<"idle" | "ready" | "error">("idle");

	const nearEnd = index >= 1;
	useEffect(() => {
		if (
			!nearEnd ||
			state === "ready" ||
			state === "error" ||
			stories.length <= pageSize
		)
			return;
		const controller = new AbortController();

		loadPage(controller.signal, fixtureSelection)
			.then(() => {
				if (!controller.signal.aborted) setState("ready");
			})
			.catch(() => {
				if (!controller.signal.aborted) setState("error");
			});
		return () => controller.abort();
	}, [nearEnd, stories, state]);
	const feed =
		state === "ready" || index >= pageSize
			? stories
			: stories.slice(0, pageSize);
	return {
		feed,
		state: state === "idle" && nearEnd ? ("loading" as const) : state,
		retry: () => {
			setState("idle");
		},
	};
}
