import { accountPreview } from "./onboarding/Walkthrough";
import { MissingPage } from "./errors/Recovery";
import { Daybook } from "./for-you/Daybook";
import { MobileBrand } from "./MobileBrand";
import { AppLoader } from "./AppLoader";
import {
	Friends,
	friendsDemo,
	friendsEnabled,
	readingRoomEnabled,
} from "./features";
import { ReaderLoader } from "./reader/ReaderLoader";
import { lazy, Suspense } from "react";
import { account, live, prepared } from "./account/port";

import {
	Armchair,
	ArrowLeft,
	Compass,
	Library,
	UserRound,
	Type,
	Languages,
	AudioLines,
	ChevronRight,
	SlidersHorizontal,
} from "lucide-react";
import { useEffect, useLayoutEffect, useState, useRef } from "react";

import {
	createCatalog,
	isPrepared,
	bookOrder,
	allStories,
} from "@riffle/core/catalog";
import { MobileBookSearch, Sidebar } from "./Sidebar";
import { useMedia } from "./useMedia";
import { Feed } from "./feed/Feed";
import { JudgesGuide } from "./feed/JudgesGuide";
import { ViewToggle, useZenMode } from "./feed/ViewToggle";
import { useFeed } from "./fixtures/useFeed";

import {
	discoverLanguage,
	languagePreference,
	narrationLanguages,
	narrationLocales,
} from "@riffle/core/languages";
import { useSocialProfile } from "./profile/useSocialProfile";

import { finishWelcome } from "./onboarding/enterDiscover";
import { useActivity } from "./library/useActivity";
import { useSession, update } from "./library/session";
import { toggle, rank, defaults, type Taste } from "@riffle/core/library";

import { rememberMode } from "./reader/positions";

import { goTo, back, openLink, parseRoute, useRoutePath } from "./navigation";
import type { PreparedFeed as CatalogFeed, Selection } from "./feed/prepared";
import { Portrait } from "./profile/Portrait";
const AccountTour = lazy(() =>
	import("./onboarding/AccountTour").then(
		(m) => ({ default: m.AccountTour }),
		() => ({ default: () => null }),
	),
);
const Tastes = lazy(() =>
	import("./onboarding/Tastes").then((m) => ({ default: m.Tastes })),
);
const LibraryView = lazy(() =>
	import("./library/Library").then((m) => ({ default: m.LibraryView })),
);
const loadReader = () =>
	import("./reader/Reader").then((m) => ({ default: m.Reader }));
const Reader = lazy(loadReader);
const Source = lazy(() =>
	import("./reader/Source").then((m) => ({ default: m.Source })),
);
const BookDetail = lazy(() =>
	import("./reader/BookDetail").then((m) => ({ default: m.BookDetail })),
);

const Profile = lazy(() =>
	import("./profile/Profile").then((m) => ({ default: m.Profile })),
);
const ReadingSettings = lazy(() =>
	import("./reader/Preferences").then((m) => ({
		default: m.ProfileReadingSettings,
	})),
);
const ForYou = lazy(() =>
	import("./for-you/ForYou").then((m) => ({ default: m.ForYou })),
);
const ReadingStats = lazy(() =>
	import("./profile/ReadingStats").then((m) => ({ default: m.ReadingStats })),
);
const Login = lazy(() => import("./account/Login"));
const Imports = lazy(() => import("./library/Imports"));
const Volume = lazy(() => import("./reader/Volume"));
const Room = readingRoomEnabled ? lazy(() => import("./library/Room")) : null;
const LiveEdition = lazy(() => import("./reader/LiveEdition"));
const catalog = createCatalog();
const editorial = catalog.feed();
const tabs = [
	{ label: "Discover", icon: Compass, path: "discover" },
	{ label: "For you", icon: Daybook, path: "for-you" },
	{ label: "Library", icon: Library, path: "library" },
	{ label: "Profile", icon: UserRound, path: "profile" },
];
function isPlainKey(event: KeyboardEvent) {
	return !(
		event.defaultPrevented ||
		event.repeat ||
		event.altKey ||
		event.ctrlKey ||
		event.metaKey ||
		event.shiftKey
	);
}
function usesArrowKeys(target: EventTarget | null) {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable ||
			target.closest(
				"input,textarea,select,audio,video,[role=slider],[role=listbox],.card-menu,[aria-expanded=true]",
			))
	);
}
export function App({
	PreparedFeed,
}: {
	PreparedFeed: typeof CatalogFeed | undefined;
}) {
	// The feed shell unmounts while a requested passage is being authorized.
	useEffect(() => {
		function leavePassage(event: KeyboardEvent) {
			if (
				document.querySelector(".volume, .welcome") ||
				!/^\/(read|idea)\//.test(location.pathname) ||
				!isPlainKey(event)
			)
				return;
			if (
				event.key === "Escape" ||
				(event.key === "ArrowLeft" &&
					!usesArrowKeys(event.target) &&
					!window.getSelection()?.toString())
			) {
				event.preventDefault();
				back();
			}
		}
		window.addEventListener("keydown", leavePassage);
		return () => window.removeEventListener("keydown", leavePassage);
	}, []);
	const { owner, error, data } = useSession();
	const welcome = owner !== "guest" && !data.taste.introduced;
	useLayoutEffect(() => {
		if (welcome) {
			document.title = "Choose your interests · Riffle";
			window.scrollTo(0, 0);
			document.querySelector<HTMLElement>(".welcome")?.focus();
		}
	}, [welcome]);
	if (welcome) {
		return (
			<main className="welcome" tabIndex={-1}>
				<Suspense fallback={<AppLoader />}>
					<Tastes
						first
						welcome
						reader={account}
						taste={data.taste}
						stories={prepared ? [] : editorial}
						apply={(taste, { skip }) => void finishWelcome(taste, skip)}
					/>
				</Suspense>
			</main>
		);
	}
	return (
		<>
			{error && (
				<div role="alert">Changes may not persist. Check browser storage.</div>
			)}
			<Suspense fallback={<AppLoader />}>
				{PreparedFeed ? (
					<PreparedFeed key={owner}>
						{(selection) => <Shell selection={selection} />}
					</PreparedFeed>
				) : (
					<Shell key={owner} />
				)}
			</Suspense>
		</>
	);
}
function Shell({ selection }: { selection?: Selection }) {
	const routePath = useRoutePath();
	const desktop = useMedia("(min-width: 960px)");
	const { data, owner } = useSession();
	const { taste } = data;
	const likedIdeas = new Set(data.ideaLikes);
	const likes = [
		...new Set([
			...data.likes,
			...allStories.filter((s) => likedIdeas.has(s.id)).map((s) => s.bookId),
		]),
	];
	const { large, hindi } = taste;
	const saved = allStories.filter((item) => data.saved.includes(item.id));
	const [fixtures, setStories] = useState(() =>
		selection ? [] : rank(editorial, taste, likes),
	);
	const stories = selection?.stories ?? fixtures;
	function setTaste(next: Taste) {
		update((value) => ({ ...value, taste: next }));
	}
	function setLarge(value: boolean) {
		setTaste({ ...taste, large: value });
	}
	function setHindi(value: boolean) {
		setTaste({
			...taste,
			discoverLocale: value ? "hi" : "en",
			hindi: value,
			narrateHindi: prepared ? value : taste.narrateHindi,
		});
	}
	function apply(next: Taste) {
		setTaste(next);
		if (selection) {
			const anchor = taste.introduced ? history.state?.mixed : undefined;
			goTo(anchor ? "/discover/" + anchor : "/discover", true);
			selection.restart();
			return;
		}
		const order = rank(editorial, next, likes);
		setStories(order);
		const anchor = history.state?.mixed;
		const id =
			taste.introduced && order.some((item) => item.id === anchor)
				? anchor
				: order[0]?.id;
		goTo("/discover/" + id, true);
	}
	const main = useRef<HTMLElement>(null);
	const route = parseRoute(routePath, stories, catalog.book);
	const page = route.kind;
	useEffect(() => {
		// Sample passages ship with the cards. Warm their renderer while online.
		if (!live && (page === "discover" || page === "mode"))
			void loadReader().catch(() => {});
	}, [page]);
	const social = useSocialProfile(
		friendsEnabled && !friendsDemo && (!desktop || page === "profile")
			? account?.owner
			: undefined,
		page === "profile" ? "profile" : page === "friends" ? "friends" : "other",
	);
	const { zen, setZen } = useZenMode();
	const canSwitchView = desktop && page === "discover";
	const story = "story" in route ? route.story : undefined;

	const mixedIndex = stories.findIndex((item) => item === story);
	const fixtureFeed = useFeed(
		fixtures,
		!selection && page === "discover" ? mixedIndex : -1,
	);
	const mixedFeed = selection
		? { ...selection, feed: selection.stories }
		: fixtureFeed;
	const mode = page === "mode" && story;
	const feed = mode ? bookOrder(mode) : mixedFeed.feed;
	const index = feed.findIndex((item) => item === story);
	const discover = (page === "discover" || page === "mode") && story;
	const detail =
		story &&
		(page === "read" ||
			page === "book" ||
			page === "source" ||
			page === "volume");
	const requiresFixtureCheck = live && detail && !selection;
	useActivity(
		page,
		discover || requiresFixtureCheck || selection?.passageNotice
			? undefined
			: story,
	);
	const canGoBack = page === "imports" || detail || page === "onboarding";
	const mixed =
		stories.find((item) => item.id === history.state?.mixed) ?? stories[0];
	const mixedLink = mixed ? "/discover/" + mixed.id : "/discover";
	useEffect(() => {
		if (mode) rememberMode(mode).catch(() => setPositionError(true));
	}, [mode]);
	const [positionError, setPositionError] = useState(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: Restore focus and scroll for URL changes within the same story.
	useLayoutEffect(() => {
		if (page === "discover" && story)
			history.replaceState({ ...history.state, mixed: story.id }, "");
		document.title =
			(detail || (page === "mode" && story)
				? story.title
				: (tabs.find((tab) => tab.path === page)?.label ??
					new Map([
						["friends", "Friends"],
						["login", "Log in or sign up"],
						["imports", "Add your own book"],
						["room", "Reading room"],
						["stats", "Reading stats"],
						["onboarding", "Interests"],
					]).get(page) ??
					"Page unavailable")) + " · Riffle";
		const target = Array.from(
			main.current?.querySelectorAll<HTMLAnchorElement>("a:not([inert] *)") ??
				[],
		).find(
			(link) =>
				(link.dataset.returnFocus ?? link.pathname + link.search) ===
				history.state?.focus,
		);
		if (page !== "source") window.scrollTo(0, history.state?.scroll ?? 0);
		if (target) target.focus({ preventScroll: page === "source" });
		else main.current?.focus({ preventScroll: true });
	}, [routePath, detail, page, story]);
	useEffect(() => {
		function keyboard(event: KeyboardEvent) {
			if (
				document.querySelector(".volume, dialog[open]") ||
				!isPlainKey(event) ||
				page === "read" ||
				page === "volume"
			)
				return;
			if (canGoBack && event.key === "Escape") {
				const close =
					main.current?.querySelector<HTMLAnchorElement>(".import-close");
				if (close) close.click();
				else back();
				return;
			}
			if (
				!discover ||
				window.getSelection()?.toString() ||
				usesArrowKeys(event.target)
			)
				return;
			const target = event.target;
			if (target instanceof HTMLElement) {
				// Focus stays on the speaker, closed menu or restored reading link.
				// These controls use Enter/Space, so arrows still belong to the feed.
				if (
					target.closest("button,a") &&
					!(
						prepared &&
						target.closest(
							'[data-active="true"] :is(.card, .desktop-actions), .pager',
						)
					)
				)
					return;
			}
			if (event.key === "ArrowRight") {
				const link = main.current?.querySelector<HTMLElement>(
					'[data-active="true"] :is(a[href^="/read/"],.private-card .continue .primary)',
				);
				if (link) {
					event.preventDefault();
					// Back can cancel the reader transition before the feed unmounts.
					link.focus({ preventScroll: true });
					link.click();
				}
			}
			const next = event.key === "ArrowDown" || event.key === "PageDown";
			if (next || event.key === "ArrowUp" || event.key === "PageUp") {
				const direction = next ? "next" : "previous";
				const button = main.current?.querySelector<HTMLButtonElement>(
					`[data-step="${direction}"]`,
				);
				if (button && !button.disabled) {
					event.preventDefault();
					button.click();
				}
			}
		}
		window.addEventListener("keydown", keyboard);
		return () => window.removeEventListener("keydown", keyboard);
	});
	const fromCard =
		page === "read" &&
		routePath.startsWith("/read/") &&
		story &&
		isPrepared(story) &&
		story.access === "complete" &&
		!selection?.passageNotice
			? story
			: undefined;
	function renderPage() {
		if (fromCard) {
			const point = fromCard.passage.continuation?.start;
			return (
				<Suspense fallback={<ReaderLoader />}>
					<Volume
						key={routePath}
						story={fromCard}
						initial={point?.block ?? fromCard.sourceOrdinal ?? 0}
						offset={point?.offset ?? 0}
						intent="card"
					/>
				</Suspense>
			);
		}
		if (route.kind === "volume" && prepared)
			return (
				<Suspense fallback={<ReaderLoader />}>
					<Volume
						key={routePath}
						story={route.story}
						initial={route.start}
						noteId={route.noteId}
						intent={route.intent}
					/>
				</Suspense>
			);
		if (route.kind === "source")
			return (
				<Source
					key={routePath}
					story={route.story}
					paragraph={route.paragraph}
					large={large}
					toggleSize={() => setLarge(!large)}
					mixed={mixedLink}
				/>
			);
		if (detail && page === "read")
			return (
				<Reader
					key={story.id}
					passageNotice={selection?.passageNotice}
					story={story}
					hindi={hindi}
					toggle={() => setHindi(!hindi)}
				/>
			);
		if (detail) return <BookDetail key={story.id} story={story} />;

		if (route.kind === "imports" && prepared)
			return (
				<Suspense fallback={<p role="status">Opening private books…</p>}>
					{(!route.id ||
						route.action === "edit" ||
						route.action === "cards" ||
						route.action === "review") && (
						<div inert className="import-background">
							<LibraryView backdrop data={data} stories={allStories} />
						</div>
					)}
					<Imports key={routePath} id={route.id} action={route.action} />
				</Suspense>
			);
		if (Room && page === "room" && prepared)
			return (
				<Suspense fallback={<p role="status">Opening reading room…</p>}>
					<Room />
				</Suspense>
			);
		if (route.kind === "library")
			return (
				<LibraryView
					key={route.selected}
					search={!desktop && <MobileBookSearch />}
					initial={route.selected}
					data={data}
					stories={allStories}
				/>
			);
		if (page === "for-you")
			return <ForYou key={account?.owner} stories={allStories} />;
		if (page === "stats") return <ReadingStats stories={allStories} />;
		if (route.kind === "friends" && Friends)
			return (
				<Suspense fallback={<p role="status">Opening Friends…</p>}>
					<Friends key={account?.owner ?? "guest"} route={route} />
				</Suspense>
			);
		if (page === "onboarding")
			return (
				<Tastes
					reader={account}
					taste={taste}
					stories={selection?.stories ?? editorial}
					apply={apply}
					first={!taste.introduced}
				/>
			);
		if (page === "profile")
			return (
				<Profile stories={allStories} social={social}>
					{!desktop && prepared && readingRoomEnabled && (
						<a className="setting" href="/room" onClick={openLink}>
							<Armchair aria-hidden="true" />
							Reading room
							<ChevronRight aria-hidden="true" />
						</a>
					)}
					<Suspense
						fallback={<span role="status">Loading reading preferences…</span>}
					>
						<ReadingSettings />
					</Suspense>

					<a className="setting" href="/onboarding" onClick={openLink}>
						<SlidersHorizontal aria-hidden="true" /> Edit interests{" "}
						<ChevronRight aria-hidden="true" />
					</a>

					<button
						className="setting"
						type="button"
						aria-pressed={large}
						onClick={() => setLarge(!large)}
					>
						<Type aria-hidden="true" /> Large text
					</button>
					{prepared ? (
						<label className="setting">
							<Languages aria-hidden="true" />
							Reading and Discover language
							<select
								value={discoverLanguage(taste)}
								onChange={(event) => {
									const locale = narrationLocales.find(
										(code) => code === event.currentTarget.value,
									);
									if (locale)
										setTaste({ ...taste, ...languagePreference(locale) });
								}}
							>
								{narrationLocales.map((code) => (
									<option key={code} value={code}>
										{narrationLanguages[code]}
									</option>
								))}
							</select>
						</label>
					) : (
						<>
							<button
								className="setting"
								type="button"
								aria-pressed={hindi}
								onClick={() => setHindi(!hindi)}
							>
								<Languages aria-hidden="true" /> Prefer Hindi
							</button>

							<button
								type="button"
								className="setting"
								aria-pressed={taste.narrateHindi}
								onClick={() =>
									setTaste({ ...taste, narrateHindi: !taste.narrateHindi })
								}
							>
								<AudioLines aria-hidden="true" /> Hindi narration
							</button>
						</>
					)}
					<div className="reset-row">
						<button
							type="button"
							className="pill"
							onClick={() => {
								setTaste({
									...defaults(),
									walkthrough: taste.walkthrough,
									accountTour: taste.accountTour,
									introduced: taste.introduced,
								});
								if (selection) selection.restart();
								else setStories([...editorial]);
							}}
						>
							Reset preferences
						</button>
					</div>
				</Profile>
			);
		return <MissingPage />;
	}

	const activeTab =
		page === "friends" || page === "stats"
			? "profile"
			: page === "imports"
				? "library"
				: page === "mode"
					? "discover"
					: page;
	const fullBleed =
		!desktop && ["library", "for-you", "profile"].includes(page);
	const friendsAccess =
		route.kind === "friends" && !friendsDemo && !account?.owner;
	if (page === "onboarding")
		return (
			<main ref={main} data-page="onboarding" className="welcome" tabIndex={-1}>
				{renderPage()}
			</main>
		);
	if (page === "login")
		return (
			<main className="login-page" tabIndex={-1} ref={main}>
				<Suspense fallback={<AppLoader />}>
					<Login />
				</Suspense>
			</main>
		);
	if (fromCard || page === "volume")
		return (
			<main className="book-stage" tabIndex={-1} ref={main}>
				{renderPage()}
			</main>
		);
	return (
		<div
			className={large ? "large" : ""}
			data-page={page}
			data-full-bleed={fullBleed || undefined}
			data-wide-folio={
				(!friendsAccess &&
					["library", "stats", "for-you", "friends"].includes(page)) ||
				undefined
			}
		>
			{!desktop &&
				!fullBleed &&
				!friendsAccess &&
				page !== "source" &&
				page !== "read" && <MobileBrand key={page} main={main} />}
			{desktop ? (
				<Sidebar
					page={page}
					mixedLink={mixedLink}
					discoverView={
						canSwitchView ? { collapsed: zen, setCollapsed: setZen } : undefined
					}
				/>
			) : (
				<nav className="mobile-pill" aria-label="Main">
					{tabs.map(({ path, label, icon: Icon }) => (
						<a
							onClick={openLink}
							key={path}
							href={
								path === "discover" && page !== "discover"
									? mixedLink
									: "/" + path
							}
							aria-current={
								page === path
									? "page"
									: path === activeTab
										? "location"
										: undefined
							}
							aria-description={
								path === "profile" && social?.incoming
									? "Pending friend requests"
									: undefined
							}
						>
							{path === "profile" ? (
								<span
									className="mobile-portrait"
									data-pending={social?.incoming || undefined}
								>
									<Portrait
										guest={owner === "guest"}
										photo={account?.image}
										name={account?.name || "Reader"}
										avatar={social?.avatar}
									/>
								</span>
							) : (
								<Icon aria-hidden="true" />
							)}
							{label}
						</a>
					))}
				</nav>
			)}
			<main
				tabIndex={-1}
				ref={main}
				className={friendsAccess ? "login-page friends-access" : undefined}
				data-zen={(canSwitchView && zen) || undefined}
			>
				{friendsAccess ? (
					<Suspense fallback={<AppLoader />}>
						<Login
							friends={route.section === "join" ? "invitation" : "overview"}
						/>
					</Suspense>
				) : discover ? (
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
						{canSwitchView && <ViewToggle zen={zen} setZen={setZen} />}
						{canSwitchView && <JudgesGuide />}
						<Feed
							key={page}
							discovery={page === "discover"}
							feed={feed}
							feedWindow={selection?.window}
							state={mode ? "ready" : mixedFeed.state}
							retry={mixedFeed.retry}
							{...(selection && !mode && feed.length > 1
								? {
										revisit: () => {
											goTo("/discover", true);
											selection.restart();
										},
									}
								: {})}
							index={index}
							likes={data.ideaLikes ?? []}
							saved={saved}
							onLike={(item) =>
								update((value) => ({
									...value,
									ideaLikes: toggle(value.ideaLikes ?? [], item.id),
								}))
							}
							onSave={(item) =>
								update((value) => ({
									...value,
									saved: toggle(value.saved, item.id),
								}))
							}
						/>
					</>
				) : (
					<div
						className={
							page === "source" || page === "read" ? "sheet" : "sheet folio"
						}
					>
						{canGoBack && (
							<button type="button" className="back" onClick={back}>
								<ArrowLeft />
								Back
							</button>
						)}
						{requiresFixtureCheck && story ? (
							<Suspense fallback={<ReaderLoader />}>
								<LiveEdition key={routePath} page={page} story={story}>
									{renderPage()}
								</LiveEdition>
							</Suspense>
						) : (
							renderPage()
						)}
					</div>
				)}
			</main>
			{(owner === "account" || accountPreview) && (
				<Suspense fallback={null}>
					<AccountTour page={page} preview={accountPreview} />
				</Suspense>
			)}
		</div>
	);
}
