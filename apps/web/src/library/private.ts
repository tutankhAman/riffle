import { useState, useEffect } from "react";
import type { Details, CardSet } from "@riffle/core/imports";
import { account, prepared } from "../account/port";

export type Item = {
	id: string;
	title: string;
	format: string;
	stage: "processing" | "failed" | "ready";
	details: Details | null;
	pages: number;
	total: number;
	cardInfo: (Omit<CardSet, "ideas"> & { count: number }) | null;
};
export type Shelf = {
	enabled: boolean;
	cloud: boolean;
	canAnalyze: boolean;
	items: Item[];
};
export function defaults(title: string): Details {
	const colors = ["#723c35", "#334e42", "#203c54", "#684051", "#68502b"];
	return {
		title,
		author: "",
		isbn: "",
		genre: "general",
		language: "en",
		cover: "",
		color:
			colors[
				Array.from(title).reduce((n, c) => n + c.charCodeAt(0), 0) %
					colors.length
			]!,
	};
}
export async function request(
	owner: string,
	path: string,
	init: RequestInit = {},
) {
	const result = await fetch("/v1/me/imports/" + path, {
		...init,
		redirect: "error",
		cache: "no-store",
		headers: { "x-reader": owner, ...init.headers },
	});
	if (!result.ok) throw Error(String(result.status));
	return result;
}
export function usePrivateShelf(enabled = true) {
	const owner =
		enabled &&
		prepared &&
		account?.owner &&
		import.meta.env?.VITE_RIFFLE_READER_ONLY !== "true"
			? account.owner
			: "";
	const [data, set] = useState<{
		owner: string;
		shelf: Shelf;
		revision: number;
	}>();
	const [revision, refresh] = useState(0);
	const [failed, fail] = useState(false);
	useEffect(() => {
		if (!owner) return;
		let active = true,
			timer = 0;
		const pending = (i: Item) =>
			i.stage === "processing" || i.cardInfo?.status === "working";
		async function load(previous?: Shelf) {
			try {
				const ids = previous?.items.filter(pending).map((i) => i.id) ?? [];
				const partial = ids.length > 0 && ids.length <= 32;
				const path = partial
					? "shelf?" + new URLSearchParams(ids.map((id) => ["id", id]))
					: "shelf";
				const shelf: Shelf = await (await request(owner, path)).json();
				if (!active) return;
				if (partial && previous) {
					const changes = new Map(shelf.items.map((i) => [i.id, i]));
					shelf.items = previous.items.flatMap((item) => {
						if (!pending(item)) return [item];
						const updated = changes.get(item.id);
						if (!updated) return [];
						if (updated.details)
							updated.details.cover = item.details?.cover ?? "";
						return [updated];
					});
				}
				fail(false);
				set({ owner, shelf, revision });
				if (shelf.items.some(pending))
					timer = window.setTimeout(() => void load(shelf), 3000);
			} catch {
				if (active) fail(true);
			}
		}
		void load();
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [owner, revision]);
	return {
		owner,
		shelf: data?.owner === owner ? data.shelf : undefined,
		refreshing: data?.revision !== revision,
		failed,
		reload: () => {
			fail(false);
			refresh((n) => n + 1);
		},
	};
}
export const privateCardId = (id: string, number: number) =>
	`private-${id}-${number}`;

export type Marks = {
	liked: boolean;
	saved: number[];
	seen: number[];
	recalled: number[];
	finished: number;
};
const key = (owner: string, id: string) =>
	"riffle:private-marks:" + owner + ":" + id;
export function marks(owner: string, id: string): Marks {
	try {
		const v = localStorage.getItem(key(owner, id));
		if (v) return JSON.parse(v);
	} catch {
		/* Ignore corrupt or unavailable local storage. */
	}
	return { liked: false, saved: [], seen: [], recalled: [], finished: 0 };
}
export function mark(owner: string, id: string, patch?: Partial<Marks>) {
	try {
		if (patch)
			localStorage.setItem(
				key(owner, id),
				JSON.stringify({ ...marks(owner, id), ...patch }),
			);
		else localStorage.removeItem(key(owner, id));
		window.dispatchEvent(new Event("private-marks"));
	} catch {
		/* Private browsing may block storage. */
	}
}
export function status(item: Item) {
	const c = item.cardInfo;
	if (!c) return "Just read";
	return (
		c.count +
		" of " +
		c.target +
		" cards" +
		(c.status === "working"
			? " · Creating…"
			: c.status === "failed"
				? " · " + (c.reason ?? "Interrupted")
				: "") +
		(c.cost ? " · ≈ ₹" + (c.cost / 1e6).toFixed(2) : "")
	);
}
