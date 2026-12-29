import { useEffect, useState } from "react";
import { Bookmark, ChevronRight, Heart, Notebook } from "lucide-react";
import { createCatalog, isPrepared, type Story } from "@riffle/core/catalog";
import { discoverLanguage } from "@riffle/core/languages";
import { account, prepared } from "../account/port";
import { useCards } from "../feed/PrivateCard";
import { Jacket } from "../library/Bookshelf";
import { PrivateCover } from "../library/PrivateCover";
import { defaults, marks, privateCardId } from "../library/private";
import { useSession } from "../library/session";
import { exploreImport, openLink } from "../navigation";
import "./cardList.css";

const fixtures = createCatalog().feed();
type Kind = "ideaLikes" | "saved";
const tabs = [
	[undefined, "Overview", Notebook, "/profile"],
	["ideaLikes", "Liked", Heart, "/profile?liked"],
	["saved", "Saved", Bookmark, "/profile?saved"],
] as const;

export function CardTabs({ current }: { current: Kind | undefined }) {
	return (
		<nav className="journal-tabs" aria-label="Profile sections">
			{tabs.map(([key, label, Icon, href]) => (
				<a
					key={label}
					href={href}
					onClick={openLink}
					aria-current={key === current ? "page" : undefined}
				>
					<Icon aria-hidden="true" />
					{label}
				</a>
			))}
		</nav>
	);
}

type Preview = { id: string; hook: string; hookHi: string; setup?: string };
function usePreviews(ids: string[]) {
	const [copy, setCopy] = useState(new Map<string, Preview | undefined>());
	const missing = ids.filter((id) => !copy.has(id)).slice(0, 20);
	const request = missing.length ? JSON.stringify({ ids: missing }) : "";
	useEffect(() => {
		if (!request) return;
		const controller = new AbortController();
		async function load() {
			const response = await fetch("/v1/cards", {
				method: "POST",
				body: request,
				headers: { "content-type": "application/json" },
				signal: controller.signal,
			});
			if (!response.ok) return;
			const cards: Preview[] = await response.json();
			if (!controller.signal.aborted)
				setCopy((previous) => {
					const next = new Map(previous);
					// A successful response can omit withdrawn ideas. Continue to the next batch.
					for (const id of JSON.parse(request).ids) next.set(id, undefined);
					for (const card of cards) next.set(card.id, card);
					return next;
				});
		}
		// Chapter titles remain usable when preview text is offline.
		void load().catch(() => {});
		return () => controller.abort();
	}, [request]);
	return copy;
}

export function CardList({
	kind,
	stories,
}: {
	kind: Kind;
	stories: readonly Story[];
}) {
	const { data } = useSession();
	const [limit, show] = useState(20);
	const { slots, loaded, failed, reload } = useCards(true, data[kind] ?? []);
	const byId = new Map(stories.map((story) => [story.id, story]));
	const imports = new Map(
		slots.map((slot) => [privateCardId(slot.item.id, slot.number), slot]),
	);
	const local =
		kind === "saved"
			? slots
					.filter((slot) =>
						marks(slot.owner, slot.item.id).saved.includes(slot.number),
					)
					.map((slot) => privateCardId(slot.item.id, slot.number))
			: [];
	const ids = [...new Set([...local, ...(data[kind] ?? [])])]
		.reverse()
		.filter((id) => byId.has(id) || imports.has(id));
	const visible = ids.slice(0, limit);
	const copy = usePreviews(
		visible.filter((id) => {
			const story = byId.get(id);
			return story && isPrepared(story) && !story.hook;
		}),
	);
	const hindi = discoverLanguage(data.taste) === "hi";
	const loading =
		prepared &&
		account?.owner &&
		import.meta.env?.VITE_RIFFLE_READER_ONLY !== "true" &&
		!loaded &&
		!failed;
	const liked = kind === "ideaLikes";
	return (
		<section
			className="journal-cards"
			aria-label={liked ? "Liked cards" : "Saved cards"}
		>
			{visible.map((id) => {
				const story = byId.get(id);
				const slot = imports.get(id);
				const preview = copy.get(id);
				const translated =
					hindi &&
					(slot?.idea.hookHi ||
						preview?.hookHi ||
						(story && isPrepared(story) && story.hookHi));
				const hook =
					translated ||
					slot?.idea.hook ||
					preview?.hook ||
					story?.hook ||
					(story && isPrepared(story) ? story.chapter : "");
				const setup = translated
					? slot?.idea.setupHi
					: (slot?.idea.setup ??
						preview?.setup ??
						(story && isPrepared(story) ? story.setup : undefined));
				const content = (
					<>
						{story ? (
							<Jacket story={story} />
						) : (
							slot && (
								<PrivateCover
									details={slot.item.details ?? defaults(slot.item.title)}
								/>
							)
						)}
						<span className="journal-copy">
							<small>{story?.title ?? slot?.item.title}</small>
							<span lang={translated ? "hi" : "en"}>
								{setup && setup + " "}
								{hook}
								{story?.question && " " + story.question}
							</span>
						</span>
						<ChevronRight aria-hidden="true" />
					</>
				);
				return slot ? (
					<button
						type="button"
						className="journal-card"
						key={id}
						onClick={() => exploreImport(slot.item.id, slot.number)}
					>
						{content}
					</button>
				) : (
					<a
						className="journal-card"
						key={id}
						href={
							(story && !isPrepared(story) && !fixtures.includes(story)
								? "/mode/"
								: "/discover/") + id
						}
						onClick={openLink}
					>
						{content}
					</a>
				);
			})}
			{ids.length > limit && (
				<button type="button" className="pill" onClick={() => show(limit + 20)}>
					Show more
				</button>
			)}
			{failed && (
				<p role="alert">
					Couldn’t load your imported cards.{" "}
					<button type="button" onClick={reload}>
						Retry
					</button>
				</p>
			)}
			{loading && <p role="status">Loading your cards…</p>}
			{!ids.length && !failed && !loading && (
				<div className="journal-empty">
					<strong>{liked ? "No liked cards yet" : "No saved cards yet"}</strong>
					<p>
						{liked
							? "Tap the heart on a card to find it here."
							: "Tap the bookmark on a card to read it later."}
					</p>
					<a href="/discover" onClick={openLink}>
						Discover cards <ChevronRight aria-hidden="true" />
					</a>
				</div>
			)}
		</section>
	);
}
