import { createQueries } from "@riffle/api-client";
import { skipToken, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Reader } from "../types";
import { getFriends } from "../live";

export function useLookup<T>(path: string | null) {
	const [queries] = useState(createQueries);
	return useQuery(
		{
			queryKey: ["friends", path],
			queryFn: path ? ({ signal }) => getFriends<T>(path, signal) : skipToken,
			gcTime: 0,
			refetchOnWindowFocus: false,
			refetchOnReconnect: false,
		},
		queries,
	);
}

export type SuggestedReader = Reader & { mutual: number };
type Page = { readers: SuggestedReader[]; next: string | null };

export function useSuggestions(owner: string | undefined) {
	const [queries] = useState(createQueries);
	const results = useInfiniteQuery(
		{
			queryKey: ["suggestions", owner],
			enabled: !!owner,
			initialPageParam: "",
			queryFn: ({ pageParam, signal }) =>
				getFriends<Page>(
					"/suggestions" +
						(pageParam ? "?cursor=" + encodeURIComponent(pageParam) : ""),
					signal,
				),
			getNextPageParam: (last) => last.next,
			gcTime: 0,
			staleTime: 30_000,
		},
		queries,
	);
	// Resume with a single fresh page even after browsing many pages. This
	// removes readers who changed their visibility while the tab was away.
	useEffect(() => {
		if (!owner || !results.isStale || results.isFetching) return;
		const refresh = () => {
			if (!document.hidden) void queries.resetQueries();
		};
		window.addEventListener("focus", refresh);
		window.addEventListener("online", refresh);
		document.addEventListener("visibilitychange", refresh);
		return () => {
			window.removeEventListener("focus", refresh);
			window.removeEventListener("online", refresh);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, [owner, queries, results.isFetching, results.isStale]);
	return results;
}

// Filter known readers immediately. Only send a complete, settled username
// to the exact-match endpoint, never a request on every keystroke.
export function useHandleSearch(term: string | null) {
	const [settled, setSettled] = useState<string | null>(null);
	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(term), 270);
		return () => window.clearTimeout(timer);
	}, [term]);
	return useLookup<{ readers: Reader[] }>(
		term && term === settled ? "/search?q=" + encodeURIComponent(term) : null,
	);
}

export function useCopy(value: string) {
	const field = useRef<HTMLInputElement>(null);
	const [result, setResult] = useState<"ready" | "copied" | "manual">("ready");
	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			setResult("copied");
		} catch {
			field.current?.focus();
			field.current?.select();
			setResult("manual");
		}
	}
	return { field, copy, result };
}
