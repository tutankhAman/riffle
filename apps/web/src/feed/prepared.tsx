import { discoverLanguage } from "@riffle/core/languages";
import { AppLoader } from "../AppLoader";
import { ReaderLoader } from "../reader/ReaderLoader";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createClient, createQueries } from "@riffle/api-client";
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
import { interest } from "@riffle/core/ranking";
import { currentData } from "../library/session";
import { openLink, useRoutePath } from "../navigation";

const queries = createQueries();
const client = createClient(location.origin);
// A rejected edition invalidates the in-memory snapshot until the next catalog load.
const revoked = new Set<string>();
const directory = new Map<string, PreparedStory>();
export async function loadDirectory() {
	const result = await client.directory.get();
	if (!result.data?.length) throw Error("Catalog unavailable");
	const records = installDirectory(
		result.data.flatMap(({ edition, items }) =>
			items.map((item) => ({ ...edition, ...item })),
		),
	);
	directory.clear();
	revoked.clear();
	for (const story of records) directory.set(story.id, story);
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
	const response = await client.editions({ id: story.editionId }).text.get({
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
		<main className="sheet">
			<h1>Edition unavailable</h1>
			<p>The catalog has changed. Refresh to find another story.</p>
			<button
				className="primary"
				type="button"
				onClick={() => {
					history.replaceState(null, "", "/discover");
					location.reload();
				}}
			>
				Refresh catalog
			</button>
		</main>
	);
}
function preferences() {
	const data = currentData();
	const activeBooks = new Set(
		Array.from(directory.values(), (story) => story.bookId),
	);
	const scores = Object.entries(data.history)
		.filter(([id]) => activeBooks.has(id))
		.map(([id, h]) => ({ id, score: interest(h, false, Date.now()) }))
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
		likes: data.likes.filter((id) => activeBooks.has(id)).slice(-10),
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
export type Selection = {
	stories: Story[];
	passageNotice?: ReactNode;
	state: Status;
	retry: () => void;
	restart: () => void;
};
function Failure({ retry }: { retry: () => void }) {
	return (
		<main className="sheet">
			<h1>Reading paused</h1>
			<p>
				This selection is unavailable. Check your connection or try a new
				selection.
			</p>
			<button className="primary" type="button" onClick={retry}>
				Try again
			</button>{" "}
			<a className="pill" href="/discover" onClick={openLink}>
				Discover
			</a>
		</main>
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
	const [stories, setStories] = useState<Story[]>([]);
	const [status, setStatus] = useState<Status>("idle");
	const pending = useRef<Request | null>(null);
	const cursor = useRef<string | undefined>(undefined);
	const [round, change] = useState(0);
	const index = stories.findIndex((s) => s.id === target);
	const discovery = page === "discover" || !page;
	const missing = discovery && !!target && directory.has(target) && index < 0;
	const near =
		!stories.length || missing || (discovery && index >= stories.length - 5);
	const failed = status === "error";
	const done = status === "ready";
	const pinned = missing || !stories.length ? target : undefined;
	useEffect(() => {
		if (!near || failed) return;
		if (missing && stories.length) {
			const anchor = directory.get(pinned);
			if (!anchor) return;
			const controller = new AbortController();
			openEdition(anchor, controller.signal)
				.then(() => {
					if (!controller.signal.aborted)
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
			const result = await queries.fetchQuery({
				queryKey: ["feed", input.requestId],
				gcTime: 0,
				queryFn: async () => {
					const response = await client.feed.post(input);
					if (!response.data) {
						if (response.status === 409 && active) {
							cursor.current = undefined;
							pending.current = null;
						}
						throw Error("Unavailable");
					}
					return response.data;
				},
			});
			if (!active) return;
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
			cursor.current = result.cursor ?? undefined;
			pending.current = null;
			setStories([...stories, ...append].slice(-75));
			setStatus(result.cursor ? "idle" : "ready");
		};
		start().catch(() => {
			if (active) setStatus("error");
		});
		return () => {
			active = false;
			controller.abort();
		};
	}, [near, round, stories, failed, done, missing, pinned]);
	function restart() {
		cursor.current = undefined;
		pending.current = null;
		setStories([]);
		setStatus("idle");
		change((n) => n + 1);
	}
	const retry = () => {
		setStatus("idle");
		change((n) => n + 1);
	};
	const requested = directory.get(
		id ?? (discovery ? (stories[0]?.id ?? "") : ""),
	);
	if (requested && !available(requested)) return <Unavailable />;
	if (discovery && (!stories.length || missing)) {
		if (status === "error") return <Failure retry={retry} />;
		if (status === "ready" && !missing) return <Failure retry={restart} />;
		return <AppLoader />;
	}
	const selection = {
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
