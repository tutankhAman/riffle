import { Daybook } from "./for-you/Daybook";
import { readingRoomEnabled } from "./features";
import { Logo } from "./Logo";
import { allStories, isPrepared, type Story } from "@riffle/core/catalog";
import { metrics, type Entry } from "@riffle/core/library";
import {
	Menu,
	X,
	ChevronLeft,
	ChevronRight,
	Compass,
	Library,
	Armchair,
	Search,
	ChartNoAxesColumn,
	UserRound,
	BookPlus,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { account, prepared } from "./account/port";
import { coverUrl } from "./feed/covers";
import { uniqueBooks, useResumeTarget } from "./library/Library";
import { useSession } from "./library/session";
import { openLink } from "./navigation";
import { PreparedCover } from "./reader/PreparedCover";
import "./sidebar.css";

function progress(story: Story, entry: Entry) {
	const stats = metrics(story, entry);
	if (stats.sourcePercent !== null) {
		const percent = stats.sourcePercent;
		return {
			percent,
			label: (percent === 0 && stats.units ? "<1" : percent) + "% read",
		};
	}
	if (stats.available) {
		const percent = Math.round((100 * stats.read) / stats.available);
		return { percent, label: percent + "% of excerpt read" };
	}
	return {
		percent: stats.ideasPercent,
		label: stats.ideasPercent + "% of ideas explored",
	};
}

function SidebarBook({
	story,
	entry,
	onSelect,
}: {
	story: Story;
	entry?: Entry;
	onSelect?: () => void;
}) {
	const [failed, setFailed] = useState(false);
	const print = coverUrl(story.bookId);
	const read = entry && progress(story, entry);
	const target = useResumeTarget(story, entry);
	const href = entry ? target.href : "#/book/" + story.id;
	const label = [story.title, story.author, read?.label]
		.filter(Boolean)
		.join(" · ");
	return (
		<a
			className="side-book"
			href={href}
			onClick={(event) => {
				openLink(event);
				if (event.defaultPrevented) onSelect?.();
			}}
			title={label}
			aria-label={label}
		>
			{isPrepared(story) && (!print || failed) ? (
				<PreparedCover story={story} size="thumbnail" />
			) : (
				<img
					src={print ?? story.cover}
					alt=""
					onError={() => setFailed(true)}
				/>
			)}
			<span className="side-copy">
				<strong>{story.title}</strong>
				<small>{story.author}</small>
			</span>
			{read && (
				<svg
					className="side-ring"
					viewBox="0 0 24 24"
					fill="none"
					aria-hidden="true"
				>
					<circle cx="12" cy="12" r="9" stroke="#e5e8e4" />
					<circle
						cx="12"
						cy="12"
						r="9"
						stroke="currentColor"
						pathLength="100"
						strokeDasharray={read.percent + " 100"}
						transform="rotate(-90 12 12)"
					/>
				</svg>
			)}
		</a>
	);
}

type SidebarProps = { page: string; mixedLink: string };

export function MobileSidebar(props: SidebarProps) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [open, setOpen] = useState(false);
	function close() {
		dialog.current?.close();
	}
	return (
		<>
			<button
				className="side-open"
				type="button"
				aria-label="Open sidebar"
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => {
					setOpen(true);
					dialog.current?.showModal();
				}}
			>
				<Menu />
				Menu
			</button>
			<dialog
				ref={dialog}
				className="side-drawer"
				aria-label="Menu"
				onClose={() => setOpen(false)}
				onKeyDown={(event) => event.stopPropagation()}
				onClick={(event) => {
					if (
						event.target === event.currentTarget ||
						(event.target instanceof Element &&
							event.target.closest("a") &&
							event.defaultPrevented)
					)
						close();
				}}
			>
				{open && <Sidebar {...props} onClose={close} />}
			</dialog>
		</>
	);
}

export function Sidebar({
	page,
	mixedLink,
	onClose,
	discoverView,
}: SidebarProps & {
	onClose?: () => void;
	discoverView?:
		| { collapsed: boolean; setCollapsed: (value: boolean) => void }
		| undefined;
}) {
	const { data, owner } = useSession();
	const [compact, setCompact] = useState(false);
	const collapsed = discoverView?.collapsed ?? compact;
	const setCollapsed = discoverView?.setCollapsed ?? setCompact;
	const [query, setQuery] = useState("");
	const input = useRef<HTMLInputElement>(null);
	const term = query.trim().toLowerCase();
	const results = term
		? uniqueBooks(
				allStories.filter((s) =>
					(s.title + " " + s.author).toLowerCase().includes(term),
				),
			)
		: [];
	const recent = Object.entries(data.history)
		.filter(
			([, e]) =>
				e.volume || e.seen.length || e.completed || Object.keys(e.days).length,
		)
		.sort(([, a], [, b]) => (b.volume?.at ?? b.at) - (a.volume?.at ?? a.at))
		.flatMap(([id, entry]) => {
			const story = allStories.find(
				(s) => s.bookId === id && s.id === entry.last,
			);
			return story ? [{ story, entry }] : [];
		})
		.slice(0, 5);
	function search() {
		setCollapsed(false);
		requestAnimationFrame(() => input.current?.focus());
	}
	const searchShortcut = useEffectEvent(search);
	useEffect(() => {
		function shortcut(event: KeyboardEvent) {
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
				event.preventDefault();
				searchShortcut();
			}
		}
		window.addEventListener("keydown", shortcut);
		return () => window.removeEventListener("keydown", shortcut);
	}, []);
	const links = [
		{ path: "discover", label: "Discover", icon: Compass },
		{ path: "for-you", label: "For you", icon: Daybook },
		{ path: "library", label: "Library", icon: Library },
		...(prepared && readingRoomEnabled
			? [{ path: "room", label: "Reading room", icon: Armchair }]
			: []),
		...(prepared
			? [{ path: "imports", label: "Add your own book", icon: BookPlus }]
			: []),
		{ path: "stats", label: "Reading stats", icon: ChartNoAxesColumn },
	];
	return (
		<aside className="sidebar" data-compact={collapsed} aria-label="Sidebar">
			<Logo />
			{onClose ? (
				<button
					className="side-close"
					type="button"
					aria-label="Close sidebar"
					onClick={onClose}
				>
					<X />
				</button>
			) : (
				<button
					type="button"
					className="side-toggle"
					aria-expanded={!collapsed}
					aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
					onClick={() => {
						setQuery("");
						setCollapsed(!collapsed);
					}}
				>
					{collapsed ? <ChevronRight /> : <ChevronLeft />}
				</button>
			)}
			{collapsed ? (
				<button
					className="side-search"
					type="button"
					aria-label="Search books"
					onClick={search}
				>
					<Search />
				</button>
			) : (
				<label className="side-search">
					<Search />
					<input
						ref={input}
						type="search"
						aria-label="Search books"
						placeholder="Search books"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Escape" && query) {
								event.preventDefault();
								setQuery("");
								input.current?.blur();
							}
						}}
					/>
					{!onClose && !query && (
						<kbd>{navigator.platform.includes("Mac") ? "⌘" : "Ctrl"} K</kbd>
					)}
				</label>
			)}
			<div className="side-scroll">
				{term ? (
					<div>
						<div className="side-label">Search results</div>
						{results.map((story) => (
							<SidebarBook
								key={story.bookId}
								story={story}
								onSelect={() => setQuery("")}
							/>
						))}
						{!results.length && <p>No matching books</p>}
					</div>
				) : (
					<>
						<div role="navigation" aria-label="Main">
							<div className="side-label">Main</div>
							{links.map(({ path, label, icon: Icon }) => (
								<a
									key={path}
									href={
										path === "discover" && page !== "discover"
											? mixedLink
											: "#/" + path
									}
									onClick={openLink}
									aria-label={label}
									title={collapsed ? label : undefined}
									aria-current={page === path ? "page" : undefined}
								>
									<Icon />
									<span>{label}</span>
								</a>
							))}
						</div>
						<div className="side-recent" key={page}>
							<div className="side-label">
								{collapsed ? "Recent" : "Recent reads"}
							</div>
							{recent.map(({ story, entry }) => (
								<SidebarBook key={story.bookId} story={story} entry={entry} />
							))}
							{!recent.length && !collapsed && (
								<p>Books you start reading will appear here.</p>
							)}
						</div>
					</>
				)}
			</div>
			<a
				className="side-profile"
				href="#/profile"
				onClick={openLink}
				aria-label="Profile"
				title="Profile"
				aria-current={page === "profile" ? "page" : undefined}
			>
				{account?.image ? <img src={account.image} alt="" /> : <UserRound />}
				<span className="side-copy">
					<span>Profile</span>
					<small>
						{account?.name ||
							account?.email ||
							(owner === "guest" ? "Guest reader" : "Test account")}
					</small>
				</span>
				<ChevronRight />
			</a>
		</aside>
	);
}
