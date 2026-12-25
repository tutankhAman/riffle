import {
	ArrowLeft,
	Compass,
	Library,
	UserRound,
	Settings2,
	BookOpen,
} from "lucide-react";
import { useEffect, useLayoutEffect, useState, useRef } from "react";

import { createCatalog, bookOrder } from "./fixtures/catalog";
import { Feed } from "./feed/Feed";
import { useFeed } from "./fixtures/useFeed";
import { BookLink } from "./feed/Card";
import { BookDetail } from "./reader/BookDetail";
import { Source } from "./reader/Source";
import { rememberMode } from "./reader/positions";
import { Reader } from "./reader/Reader";

import { back, changeCard, openLink, parseRoute, useHash } from "./navigation";
const catalog = createCatalog();
const stories = catalog.feed();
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
	const route = parseRoute(hash, stories, catalog.book);
	const page = route.kind;
	const story = "story" in route ? route.story : undefined;
	const mixedIndex = stories.findIndex((item) => item === story);
	const mixedFeed = useFeed(stories, page === "discover" ? mixedIndex : -1);
	const mode = page === "mode" && story;
	const feed = mode ? bookOrder(mode) : mixedFeed.feed;
	const index = feed.findIndex((item) => item === story);
	const discover = (page === "discover" || page === "mode") && story;
	const detail =
		story && (page === "read" || page === "book" || page === "source");
	const mixed =
		stories.find((item) => item.id === history.state?.mixed) ?? stories[0];
	const mixedLink = mixed ? "#/discover/" + mixed.id : "#/discover";
	useEffect(() => {
		if (mode) rememberMode(mode).catch(() => setPositionError(true));
	}, [mode]);
	const [positionError, setPositionError] = useState(false);
	useLayoutEffect(() => {
		if (page === "discover" && story)
			history.replaceState({ ...history.state, mixed: story.id }, "");
		document.title =
			(detail || (page === "mode" && story)
				? story.title
				: (tabs.find((tab) => tab.path === page)?.label ??
					(page === "preferences" ? "Preferences" : "Page unavailable"))) +
			" · Riffle";
		const target = Array.from(
			main.current?.querySelectorAll<HTMLAnchorElement>("a:not([inert] *)") ??
				[],
		).find((link) => link.hash === history.state?.focus);
		if (page !== "source") window.scrollTo(0, history.state?.scroll ?? 0);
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
					?.querySelector<HTMLAnchorElement>(
						'[data-active="true"] a[href^="#/read/"]',
					)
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
		if (route.kind === "source")
			return (
				<Source
					key={hash}
					story={route.story}
					paragraph={route.paragraph}
					large={large}
					toggleSize={() => setLarge(!large)}
					mixed={mixedLink}
				/>
			);
		if (detail && page === "read")
			return (
				<Reader story={story} hindi={hindi} toggle={() => setHindi(!hindi)} />
			);
		if (detail) return <BookDetail key={story.id} story={story} />;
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
							href={
								path === "discover" && page !== "discover"
									? mixedLink
									: "#/" + path
							}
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
						{mode && (
							<div className="mode-bar">
								<span>Book Mode</span>
								{positionError && (
									<span role="status">Position unavailable</span>
								)}
								<a onClick={openLink} href={mixedLink}>
									Return to discovery
								</a>
							</div>
						)}
						<Feed
							feed={feed}
							state={mode ? "ready" : mixedFeed.state}
							retry={mixedFeed.retry}
							index={index}
							likes={likes}
							saved={saved}
							onLike={(item) => {
								catalog.like(item, !likes.includes(item.bookId));
								setLikes(catalog.liked());
							}}
							onSave={(item) => {
								catalog.save(item, !saved.includes(item));
								setSaved(catalog.library());
							}}
						/>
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
