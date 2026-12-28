import { useCallback, useSyncExternalStore } from "react";

type View = {
	partner: string;
	expanded: boolean;
	previous: boolean;
	query: string;
	together: boolean;
	day: number;
};

// Only the key enters browser history. In particular, names typed into search
// stay in memory and disappear on reload.
const views = new Map<string, Partial<View>>();
let serial = 0;

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}
function refresh() {
	for (const listener of listeners) listener();
}
export function resetViews() {
	views.clear();
	refresh();
}

export function useJournalView<K extends keyof View>(
	field: K,
	initial: View[K],
) {
	const value = useSyncExternalStore(
		subscribe,
		() => views.get(history.state?.journalView)?.[field] ?? initial,
	);
	const set = useCallback(
		(next: View[K]) => {
			let key: string | undefined = history.state?.journalView;
			if (!key || !views.has(key)) {
				key = performance.timeOrigin + "-" + ++serial;
				history.replaceState({ ...history.state, journalView: key }, "");
				const oldest = views.keys().next().value;
				if (views.size >= 30 && oldest) views.delete(oldest);
			}
			views.set(key, { ...views.get(key), [field]: next });
			refresh();
		},
		[field],
	);
	return [value, set] as const;
}
