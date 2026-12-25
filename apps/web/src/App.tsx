import {
	ArrowLeft,
	ChevronLeft,
	ChevronRight,
	Compass,
	Library,
	UserRound,
	Settings2,
	BookOpen,
} from "lucide-react";
import { useEffect, useLayoutEffect, useState, useRef } from "react";

import { createCatalog, sourceLabel } from "./fixtures/catalog";
import { BookLink, Card } from "./feed/Card";
import { Reader } from "./reader/Reader";

import { back, changeCard, openLink, parseRoute, useHash } from "./navigation";
const catalog = createCatalog();
const feed = catalog.feed();
const tabs = [
	{ label: "Discover", icon: Compass, path: "discover" },
	{ label: "Library", icon: Library, path: "library" },
	{ label: "Profile", icon: UserRound, path: "profile" },
];
export function App() {
	const hash = useHash();
	const [saved, setSaved] = useState(catalog.library);
	const [likes, setLikes] = useState(catalog.liked);
	const [large, setLarge] = useState(false);
	const [hindi, setHindi] = useState(false);
	const main = useRef<HTMLElement>(null);
	const route = parseRoute(hash, feed, catalog.book);
	const page = route.kind;
	const story = "story" in route ? route.story : undefined;
	const index = feed.findIndex((item) => item === story);
	const discover = page === "discover" && story;
	const detail = story && (page === "read" || page === "book");
	useLayoutEffect(() => {
		document.title =
			(detail
				? story.title
				: (tabs.find((tab) => tab.path === page)?.label ??
					(page === "preferences" ? "Preferences" : "Page unavailable"))) +
			" · Riffle";
		const target = Array.from(main.current?.querySelectorAll("a") ?? []).find(
			(link) => link.hash === history.state?.focus,
		);
		window.scrollTo(0, history.state?.scroll ?? 0);
		if (target) target.focus();
		else main.current?.focus({ preventScroll: true });
	}, [hash, detail, page, story]);
	useEffect(() => {
		function keyboard(event: KeyboardEvent) {
			if (
				event.defaultPrevented ||
				event.repeat ||
				event.altKey ||
				event.ctrlKey ||
				event.metaKey ||
				event.shiftKey
			)
				return;
			if ((detail || page === "preferences") && event.key === "Escape") back();
			if (!discover || window.getSelection()?.toString()) return;
			if (
				event.target instanceof HTMLElement &&
				(event.target.isContentEditable ||
					event.target.closest("button,a,input,textarea,select,audio"))
			)
				return;
			if (event.key === "ArrowRight")
				main.current
					?.querySelector<HTMLAnchorElement>('a[href^="#/read/"]')
					?.click();
			if (event.key === "ArrowDown" || event.key === "ArrowUp") {
				const next = feed[index + (event.key === "ArrowDown" ? 1 : -1)];
				if (next) {
					event.preventDefault();
					changeCard(next);
				}
			}
		}
		window.addEventListener("keydown", keyboard);
		return () => window.removeEventListener("keydown", keyboard);
	});
	function renderPage() {
		if (detail && page === "read")
			return (
				<Reader story={story} hindi={hindi} toggle={() => setHindi(!hindi)} />
			);
		if (detail)
			return (
				<>
					<img className="cover" alt="" src={story.cover} />
					<h1>{story.title}</h1>
					<p>
						{story.author} · {sourceLabel(story)}
					</p>
					<a onClick={openLink} className="primary" href={"#/read/" + story.id}>
						Read{" "}
						{story.access === "retelling"
							? "retelling"
							: story.access === "excerpt"
								? "excerpt"
								: "story"}
					</a>
				</>
			);
		if (page === "library")
			return (
				<>
					<h1>Library</h1>
					{saved.length ? (
						saved.map((item) => <BookLink key={item.id} story={item} />)
					) : (
						<p>Save an idea in Discover to find it here during this visit.</p>
					)}
				</>
			);
		if (page === "profile")
			return (
				<>
					<h1>Guest reader</h1>
					<p>{saved.length} saved this visit</p>
					<a onClick={openLink} className="pill" href="#/preferences">
						Preferences
					</a>
				</>
			);
		if (page === "preferences")
			return (
				<>
					<h1>Preferences</h1>
					<div className="flex flex-wrap gap-3">
						<button
							className="pill"
							type="button"
							aria-pressed={large}
							onClick={() => setLarge(!large)}
						>
							Large text
						</button>
						<button
							className="pill"
							type="button"
							aria-pressed={hindi}
							onClick={() => setHindi(!hindi)}
						>
							Prefer Hindi
						</button>
					</div>
				</>
			);
		return (
			<>
				<h1>Page unavailable</h1>
				<a onClick={openLink} className="primary" href="#/discover">
					Discover
				</a>
			</>
		);
	}

	return (
		<div className={large ? "large" : ""} data-page={page}>
			<header>
				<a onClick={openLink} className="logo" href="#/discover">
					<BookOpen />
					Riffle
				</a>
				<nav>
					{tabs.map(({ path, label, icon: Icon }) => (
						<a
							onClick={openLink}
							key={path}
							href={"#/" + path}
							aria-current={page === path ? "page" : undefined}
						>
							<Icon />
							{label}
						</a>
					))}
				</nav>
				<a
					onClick={openLink}
					aria-label="Preferences"
					className="circle"
					href="#/preferences"
				>
					<Settings2 />
				</a>
			</header>
			<main tabIndex={-1} ref={main}>
				{discover ? (
					<>
						<Card
							key={story.id}
							story={story}
							liked={likes.includes(story.bookId)}
							onLike={() => {
								catalog.like(story, !likes.includes(story.bookId));
								setLikes(catalog.liked());
							}}
							saved={saved.includes(story)}
							onSave={() => {
								catalog.save(story, !saved.includes(story));
								setSaved(catalog.library());
							}}
						/>
						<div className="pager flex justify-center items-center gap-5">
							<button
								className="circle"
								type="button"
								aria-label="Previous story"
								disabled={!feed[index - 1]}
								onClick={() => changeCard(feed[index - 1])}
							>
								<ChevronLeft />
							</button>
							<span aria-live="polite">
								{index + 1} / {feed.length}
							</span>
							<button
								className="circle"
								type="button"
								aria-label="Next story"
								disabled={!feed[index + 1]}
								onClick={() => changeCard(feed[index + 1])}
							>
								<ChevronRight />
							</button>
						</div>
					</>
				) : (
					<div className="sheet">
						{(detail || page === "preferences") && (
							<button type="button" className="back" onClick={back}>
								<ArrowLeft />
								Back
							</button>
						)}
						{renderPage()}
					</div>
				)}
			</main>
		</div>
	);
}
