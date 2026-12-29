import { illustration } from "./illustrations";
import { seenCards } from "./mix";
import { feedError } from "./metrics";
import { bufferSize, conserve } from "./buffer";
import { Recovery } from "../errors/Recovery";
import { discoverLanguage } from "@riffle/core/languages";
import { AppLoader } from "../AppLoader";
import { ReaderLoader } from "../reader/ReaderLoader";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { createClient } from "@riffle/api-client";
import {
	installDirectory,
	makePrepared,
	bookOrder,
	type PreparedStory,
	type Card,
	type Story,
} from "@riffle/core/catalog";
import { translations } from "@riffle/core/hindi";
import { displayGenre, reviewAt } from "@riffle/core/library";
import { account } from "../account/port";
import { interest, recentVisits } from "@riffle/core/ranking";
import { currentData } from "../library/session";
import { useRoutePath } from "../navigation";

type Client = ReturnType<typeof createClient>;
type Groups = NonNullable<
	Awaited<ReturnType<Client["directory"]["get"]>>["data"]
>;
type Batch = NonNullable<Awaited<ReturnType<Client["feed"]["post"]>>["data"]>;
async function getPage(
	input: Request,
	signal: AbortSignal,
	early?: Promise<Response | null>,
) {
	const response = early
		? await early
		: await fetch("/v1/feed", {
				method: "POST",
				credentials: "include",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(input),
				signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
			});
	if (response?.status === 409 && input.cursor) return;
	if (!response?.ok) throw Error("Feed unavailable");
	return (await response.json()) as Batch;
}
// A rejected edition invalidates the in-memory snapshot until the next catalog load.
const revoked = new Set<string>();
const directory = new Map<string, PreparedStory>();
let version: string | null = null;
const ordinal = new Map<string, number>();
const activeBooks = new Set<string>();
export async function loadDirectory() {
	const result = await fetch("/v1/directory", {
		credentials: "include",
		signal: AbortSignal.timeout(12000),
	});
	if (!result.ok) throw Error("Catalog unavailable");
	const groups = (await result.json()) as Groups;
	if (!groups.length) throw Error("Catalog unavailable");
	const records = installDirectory(
		groups.flatMap(({ edition, items }) =>
			items.map((item) => ({ ...edition, ...item })),
		),
	);
	directory.clear();
	revoked.clear();
	version = result.headers.get("x-catalog-revision");
	ordinal.clear();
	activeBooks.clear();
	for (const story of records) {
		directory.set(story.id, story);
		activeBooks.add(story.bookId);
	}
	Array.from(directory.keys())
		.sort()
		.forEach((id, index) => {
			ordinal.set(id, index);
		});
}
function available(item: { id: string }) {
	const entry = directory.get(item.id);
	return !entry || !revoked.has(entry.editionId);
}
function hydrate(card: Card) {
	const item = directory.get(card.id);
	if (!item || revoked.has(item.editionId)) throw Error("Catalog changed");
	Object.assign(item, card);
	translations[item.id] = {
		hook: card.hookHi,
		action: "कहानी पढ़ें",
		question: "",
		passage: [],
	};
	return item;
}
export async function openEdition(
	story: PreparedStory,
	signal: AbortSignal,
	includeSource = false,
	after?: string,
) {
	const { createClient } = await import("@riffle/api-client");
	const response = await createClient(location.origin)
		.editions({ id: story.editionId })
		.text.get({
			query: after ? { after } : {},
			fetch: { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) },
		});
	signal.throwIfAborted();
	const items = response.data;
	const siblings = bookOrder(story);
	if (
		[401, 403, 404, 410].includes(response.status) ||
		(items &&
			(items.length !== siblings.length ||
				items.some((row, index) => siblings[index]?.id !== row.id)))
	) {
		revoked.add(story.editionId);
		for (const member of siblings) {
			const entry = directory.get(member.id);
			if (!entry) continue;
			Object.assign(entry, makePrepared(entry));
			delete translations[member.id];
		}
	}
	if (!items || revoked.has(story.editionId))
		throw Error("Edition unavailable");
	for (const { en, continuation, ...card } of items) {
		const item = hydrate(card);
		if (includeSource)
			item.passage = continuation ? { en, continuation } : { en };
	}
}
function Unavailable() {
	return (
		<Recovery
			standalone
			art="book"
			title="Edition unavailable"
			message="This edition is no longer in the catalog. Refresh to find another book."
			retry={{
				label: "Refresh catalog",
				run: () => location.replace("/discover"),
			}}
			destination={{ href: "/library", label: "My library" }}
		/>
	);
}
function preferences() {
	const data = currentData();
	const recent = account?.owner
		? []
		: recentVisits(data)
				.filter((id) => ordinal.has(id))
				.slice(-1024);
	const now = Date.now();
	const scores = Object.entries(data.history)
		.filter(([id]) => activeBooks.has(id))
		.map(([id, h]) => ({ id, score: interest(h, false, now) }))
		.sort((a, b) => b.score - a.score);
	const preferred = new Set(scores.filter((s) => s.score > 0).map((s) => s.id));
	for (const id of data.saved) {
		const book = directory.get(id)?.bookId;
		if (book) preferred.add(book);
	}
	const genres = new Set(data.taste.genres);
	for (const id of data.taste.samples) {
		const sample = directory.get(id);
		if (sample) genres.add(displayGenre(sample.genre));
	}
	return {
		locale:
			discoverLanguage(data.taste) === "hi" ? ("hi" as const) : ("en" as const),
		genres: [...genres],
		...(account?.owner
			? {}
			: version && recent.length > 32
				? {
						coverage: {
							version,
							positions: recent.map((id) => ordinal.get(id)!),
						},
					}
				: { recent }),
		likes: [
			...new Set([
				...data.likes,
				...(data.ideaLikes ?? []).map((id) => directory.get(id)?.bookId ?? ""),
			]),
		]
			.filter((id) => activeBooks.has(id))
			.slice(-10),
		preferred: [...preferred].slice(0, 8),
		avoided: scores
			.filter((s) => s.score < 0)
			.slice(-8)
			.map((s) => s.id),
	};
}
type Request = ReturnType<typeof preferences> & {
	requestId: string;
	mode: "mixed";
	cursor?: string;
};
type Status = "loading" | "ready" | "idle" | "error";
function newWindow() {
	// Freeze priority for this run so viewing a card never reorders its neighbors.
	return { offset: 0, seen: seenCards(account?.owner) };
}
export type Selection = {
	window: ReturnType<typeof newWindow>;
	stories: Story[];
	passageNotice?: ReactNode;
	state: Status;
	retry: () => void;
	restart: () => void;
};
function Failure({
	retry,
	discover = false,
}: {
	retry: () => void;
	discover?: boolean;
}) {
	const sample =
		discover &&
		Array.from(directory.values()).find(
			(story) =>
				story.access === "complete" &&
				available(story) &&
				!currentData().history[story.bookId],
		);
	return (
		<Recovery
			standalone
			title="Reading paused"
			message={
				sample
					? "Discover is unavailable. You can still read a sample or open your library."
					: "We couldn’t load this selection. Try again or choose a book from your library."
			}
			{...(sample
				? {
						secondary: {
							href: "/volume/" + sample.id + "/0",
							label: "Read a sample",
						},
					}
				: {})}
			retry={{ label: "Try again", run: retry }}
			destination={{ href: "/library", label: "My library" }}
		/>
	);
}
function EditionGate({
	after,
	story,
	preview,
	children,
}: {
	story: PreparedStory;
	after: string | undefined;
	preview?: (notice: ReactNode) => ReactNode;
	children: ReactNode;
}) {
	const [state, setState] = useState<Status>("loading");
	const [attempt, retry] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: Retry must reauthorize the same passage even when the story and position are unchanged.
	useEffect(() => {
		const controller = new AbortController();
		setState("loading");
		openEdition(story, controller.signal, true, after)
			.then(() => {
				if (!controller.signal.aborted) setState("ready");
			})
			.catch(() => {
				if (!controller.signal.aborted) setState("error");
			});
		return () => {
			controller.abort();
			// Keep only card text and paragraph counts after leaving the authorized screen.
			for (const chapter of bookOrder(story)) {
				const entry = directory.get(chapter.id);
				if (entry)
					entry.passage = { en: Array<string>(entry.blockCount).fill("") };
			}
		};
	}, [story, attempt, after]);
	if (revoked.has(story.editionId)) return <Unavailable />;
	if (preview && state === "error") {
		return preview(
			<div role="status">
				<p>
					The original passage couldn’t load. Check your connection and try
					again.
				</p>
				<button
					className="primary"
					type="button"
					onClick={() => retry((n) => n + 1)}
				>
					Retry passage
				</button>
			</div>,
		);
	}
	if (state === "error") return <Failure retry={() => retry((n) => n + 1)} />;
	return state === "ready" ? children : <ReaderLoader />;
}
function request(cursor?: string): Request {
	return {
		requestId: crypto.randomUUID(),
		mode: "mixed",
		...preferences(),
		...(cursor ? { cursor } : {}),
	};
}
export function PreparedFeed({
	children,
}: {
	children: (feed: Selection) => ReactNode;
}) {
	const routePath = useRoutePath();
	const [, page, id] = routePath.split("?")[0]!.split("/");
	const target = page === "discover" ? id : history.state?.mixed;
	const [feedWindow, setFeedWindow] = useState(newWindow);
	const [stories, setStories] = useState<Story[]>([]);
	const [status, setStatus] = useState<Status>("idle");
	const pending = useRef<Request | null>(null);
	const cursor = useRef<string | undefined>(undefined);
	const index = stories.findIndex((s) => s.id === target);
	const discovery = page === "discover" || !page;
	const missing = discovery && !!target && directory.has(target) && index < 0;
	const latency = useRef(0);
	const cadence = useRef({ at: 0, interval: 1000 });
	useEffect(() => {
		if (!discovery || !target) return;
		const now = performance.now();
		cadence.current = { at: now, interval: now - cadence.current.at };
	}, [target, discovery]);
	const buffer = bufferSize(
		latency.current,
		cadence.current.interval,
		conserve(),
	);
	const near =
		!stories.length ||
		missing ||
		(discovery && index >= stories.length - buffer);
	const failed = status === "error";
	const done = status === "ready";
	const pinned = missing || !stories.length ? target : undefined;
	useEffect(() => {
		if (!near) {
			setStatus((status) => (status === "loading" ? "idle" : status));
			return;
		}
		if (failed) return;
		if (missing && stories.length) {
			const anchor = directory.get(pinned);
			if (!anchor) return;
			const controller = new AbortController();
			openEdition(anchor, controller.signal)
				.then(() => {
					if (controller.signal.aborted) return;
					setFeedWindow(newWindow());
					setStories([anchor, ...stories.slice(0, 74)]);
				})
				.catch(() => {
					if (!controller.signal.aborted) setStatus("error");
				});
			return () => controller.abort();
		}
		if (done) return;
		const input = pending.current ?? request(cursor.current);
		pending.current = input;
		let active = true;
		const controller = new AbortController();
		setStatus("loading");
		const start = async () => {
			if (!input.cursor && account)
				await account.flush().catch(() => undefined);
			if (!active) return;
			const started = performance.now();
			const opening = await window.riffleOpening;
			delete window.riffleOpening;
			const early =
				opening &&
				opening !== "returning" &&
				"page" in opening &&
				!input.cursor &&
				!account &&
				"recent" in input &&
				input.recent.length === 0 &&
				!input.genres.length &&
				!input.likes.length &&
				!input.preferred.length &&
				!input.avoided.length &&
				input.locale === "en"
					? opening
					: undefined;
			if (early) input.requestId = early.requestId;
			let result = await getPage(input, controller.signal, early?.page);
			if (!result && active) {
				// One recovery for a stale cursor. Keep the new ID for a manual retry.
				cursor.current = undefined;
				pending.current = request();
				result = await getPage(pending.current, controller.signal);
			}
			if (!result) throw Error("Unavailable");
			if (!active) return;
			latency.current = performance.now() - started;
			const delivered = new Set(stories.map((s) => s.id));
			const fresh = result.cards
				.filter(available)
				.map(hydrate)
				.filter((s) => !delivered.has(s.id));
			const anchor = directory.get(pinned ?? "");
			if (anchor && !delivered.has(anchor.id) && !fresh.includes(anchor)) {
				await openEdition(anchor, controller.signal);
				if (!active) return;
				fresh.unshift(anchor);
			}
			const history = currentData().history;
			const unread = fresh.filter((s) => {
				const entry = history[s.bookId];
				const finished = entry?.finished[s.id];
				return (
					s.id === pinned ||
					!finished ||
					Date.now() >= reviewAt(finished, entry?.attempts[s.id])
				);
			});
			const append = unread.length ? unread : fresh;
			if (early && append[0] && !pinned) {
				const url = illustration(append[0].bookId);
				if (url) {
					const image = new Image();
					image.fetchPriority = "high";

					image.src = url;
					void image.decode().catch(() => {});
				}
			}
			cursor.current = result.cursor ?? undefined;
			pending.current = null;
			const combined = [...stories, ...append];
			const dropped = combined.length - 75;
			if (dropped > 0)
				setFeedWindow((current) => ({
					...current,
					offset: current.offset + dropped,
				}));
			setStories(combined.slice(-75));
			setStatus(result.cursor ? "idle" : "ready");
		};
		start().catch(() => {
			if (active) feedError();
			if (active) setStatus("error");
		});
		return () => {
			active = false;
			controller.abort();
		};
	}, [near, stories, failed, done, missing, pinned]);
	function restart() {
		cursor.current = undefined;
		pending.current = null;
		setFeedWindow(newWindow());
		setStories([]);
		setStatus("idle");
	}
	const retry = () => {
		setStatus("idle");
	};
	const requested = directory.get(
		id ?? (discovery ? (stories[0]?.id ?? "") : ""),
	);
	if (requested && !available(requested)) return <Unavailable />;
	if (discovery && (!stories.length || missing)) {
		if (status === "error") return <Failure discover retry={retry} />;
		if (status === "ready" && !missing)
			return <Failure discover retry={restart} />;
		return <AppLoader />;
	}
	const selection = {
		window: feedWindow,
		stories: revoked.size ? stories.filter(available) : stories,
		retry,
		state: status,
		restart,
	};
	const content = children(selection);

	const entry = directory.get(id ?? "");
	if (entry && ["source", "idea", "read", "book", "mode"].includes(page ?? ""))
		return (
			<EditionGate
				after={page === "read" ? entry.id : undefined}
				key={(page === "read" ? entry.id : entry.editionId) + page}
				{...(page === "read" && entry.reveal
					? {
							preview: (passageNotice: ReactNode) =>
								children({ ...selection, passageNotice }),
						}
					: {})}
				story={directory.get(bookOrder(entry)[0]?.id ?? "") ?? entry}
			>
				{content}
			</EditionGate>
		);
	return content;
}
