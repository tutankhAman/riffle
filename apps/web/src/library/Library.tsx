import { useNotes, type Note } from "../notes/store";
import { NoteList } from "../notes/NoteList";
import {
	ArrowUpDown,
	ArrowRight,
	ChevronDown,
	Headphones,
	Plus,
	Search,
} from "lucide-react";
import { PrivateDesk, privateBooks } from "./PrivateDesk";
import { usePrivateShelf } from "./private";
import { Bookshelf, Jacket } from "./Bookshelf";
import { synopses } from "../feed/synopses";
import "./library.css";
import { prepared } from "../account/port";
import { useEffect, useMemo, useRef, useState } from "react";
import { resume, type Position } from "../reader/positions";
import { isPrepared, type Story } from "@riffle/core/catalog";
import { openLink } from "../navigation";
import { erase, update, useSession } from "./session";
import {
	metrics,
	lastReadAt,
	toggle,
	type Entry,
	type ReaderData,
} from "@riffle/core/library";

export function useResumeTarget(story: Story, entry: Entry | undefined) {
	const volume = entry?.volume;
	const savedVolume =
		isPrepared(story) &&
		story.access === "complete" &&
		volume?.edition === story.editionId
			? volume
			: undefined;
	const lookup = !!entry && !savedVolume && story.credit === "Original";
	const [position, setPosition] = useState<Position>();
	useEffect(() => {
		if (!lookup) return;
		let active = true;
		resume(story)
			.then((value) => {
				if (active) setPosition(value);
			})
			.catch(() => {
				if (active) setPosition(undefined);
			});
		return () => {
			active = false;
		};
	}, [story, lookup]);

	if (savedVolume)
		return {
			href: "/volume/" + story.id + "/" + savedVolume.position + "?resume",
			label: "Resume book · ¶ " + (savedVolume.position + 1),
		};
	if (lookup && position)
		return {
			href: "/source/" + position.id + "/" + position.paragraph,
			label: "Resume · ¶ " + position.paragraph,
		};
	return { href: "/read/" + story.id, label: "Read again" };
}

function ResumeCover({ book }: { book: CatalogBook }) {
	const { story, entry } = book;
	const target = useResumeTarget(story, entry);
	const progress = percent(book);
	return (
		<a
			href={target.href}
			onClick={openLink}
			aria-label={`Resume reading ${story.title}, ${progress}% complete`}
		>
			<Jacket story={story} />
			<span className="resume-progress">
				<progress aria-hidden="true" value={progress} max={100} />
				{progress}%
			</span>
			<span className="resume-action">Resume reading</span>
		</a>
	);
}

export function ContinueReading({ stories }: { stories: readonly Story[] }) {
	const { data } = useSession();
	const current = useMemo(
		() => collection(data, stories).filter((book) => book.reading),
		[data, stories],
	);
	if (!current.length) return null;
	return (
		<section className="return-books" aria-label="Continue reading">
			<h2>Continue reading</h2>
			<div>
				{current.map((book) => (
					<ResumeCover key={book.story.bookId} book={book} />
				))}
			</div>
		</section>
	);
}

export function ConfirmErase({ bookId }: { bookId?: string }) {
	const [saving, setSaving] = useState(false);
	const [confirm, setConfirm] = useState(false);
	if (!confirm)
		return (
			<button className="pill" type="button" onClick={() => setConfirm(true)}>
				{bookId ? "Remove history" : "Clear all history"}
			</button>
		);
	return (
		<fieldset aria-label="Confirm deletion" className="sample">
			<strong>
				{bookId ? "Remove this book’s history?" : "Clear all reading history?"}
			</strong>
			<div>
				Progress, resume points, recall attempts and derived interests will be
				removed. Likes, saved ideas and notes stay.
			</div>
			<div className="actions">
				<button
					className="primary"
					type="button"
					disabled={saving}
					onClick={async () => {
						setSaving(true);
						if (await erase(bookId)) setConfirm(false);
						setSaving(false);
					}}
				>
					Confirm removal
				</button>
				<button
					className="pill"
					type="button"
					disabled={saving}
					onClick={() => setConfirm(false)}
				>
					Cancel
				</button>
			</div>
		</fieldset>
	);
}
function ManageBook({
	bookId,
	liked,
	history = true,
}: {
	bookId: string;
	liked: boolean;
	history?: boolean;
}) {
	return (
		<>
			{history && <ConfirmErase bookId={bookId} />}
			{liked && (
				<button
					type="button"
					className="pill"
					onClick={() =>
						update((value) => ({
							...value,
							likes: toggle(value.likes, bookId),
						}))
					}
				>
					Unlike book
				</button>
			)}
		</>
	);
}
const filters = [
	"All",
	"Reading",
	"Finished",
	"Liked",
	"Saved",
	"Notes",
] as const;
export function uniqueBooks(stories: readonly Story[]) {
	return [...new Map(stories.map((item) => [item.bookId, item])).values()];
}

function collection(
	data: ReaderData,
	stories: readonly Story[],
	notes: readonly Note[] = [],
) {
	const byId = new Map(stories.map((story) => [story.id, story]));
	const savedByBook = new Map<string, Story[]>();
	for (const id of data.saved) {
		const story = byId.get(id);
		if (!story) continue;
		const group = savedByBook.get(story.bookId) ?? [];
		group.push(story);
		savedByBook.set(story.bookId, group);
	}
	return uniqueBooks(stories)
		.flatMap((book) => {
			const entry = data.history[book.bookId];
			const saved = savedByBook.get(book.bookId) ?? [];
			const liked = data.likes.includes(book.bookId);
			if (
				!entry &&
				!saved.length &&
				!liked &&
				!notes.some((n) => n.book === book.bookId)
			)
				return [];
			const story = (entry && byId.get(entry.last)) ?? saved[0] ?? book;
			const stats = metrics(story, entry);
			const finished = !!entry?.completed;
			const reading =
				!finished && !!(entry?.volume || stats.units || stats.count);
			return [
				{
					private: false as const,
					at: lastReadAt(entry),
					completed: entry?.completed ?? 0,
					story,
					entry,
					saved,
					liked,
					stats,
					reading,
					finished,
				},
			];
		})
		.sort((a, b) => b.at - a.at);
}
type CatalogBook = ReturnType<typeof collection>[number];
export type LibraryBook = CatalogBook | ReturnType<typeof privateBooks>[number];
const sorts = {
	"Recently read": (a: LibraryBook, b: LibraryBook) => b.at - a.at,
	Title: (a: LibraryBook, b: LibraryBook) =>
		a.story.title.localeCompare(b.story.title),
	Author: (a: LibraryBook, b: LibraryBook) =>
		a.story.author.localeCompare(b.story.author),
	Genre: (a: LibraryBook, b: LibraryBook) =>
		a.story.genre.localeCompare(b.story.genre),
	Progress: (a: LibraryBook, b: LibraryBook) => percent(b) - percent(a),
	"Date finished": (a: LibraryBook, b: LibraryBook) =>
		b.completed - a.completed,
};
function percent(book: LibraryBook) {
	if (book.private) return book.percent;
	const { stats, finished } = book;
	return finished
		? 100
		: (stats.sourcePercent ??
				(stats.available
					? Math.floor((stats.read * 100) / stats.available)
					: stats.ideasPercent));
}
function ReadingDesk({ book }: { book: CatalogBook }) {
	const { story, entry, reading, finished, saved, liked, stats } = book;
	const target = useResumeTarget(story, entry);
	const full = isPrepared(story) && story.access === "complete";
	const volume =
		full && entry?.volume?.edition === story.editionId
			? entry.volume
			: undefined;
	const base = "/volume/" + story.id + "/";
	const resumeSource =
		reading && !finished && !volume && target.href.startsWith("/source/");
	const href =
		full && !resumeSource
			? base + (volume && !finished ? volume.position + "?resume" : "0")
			: reading
				? target.href
				: "/read/" + story.id;
	const label = finished
		? "Read again"
		: volume
			? "Resume book"
			: resumeSource
				? target.label
				: story.access === "excerpt"
					? "Read excerpt"
					: "Read";
	return (
		<section className="current-book" aria-label="Selected book">
			<div className="desk">
				<a
					href={"/book/" + story.id}
					onClick={openLink}
					aria-label={"About " + story.title}
				>
					<Jacket story={story} />
				</a>
				<div className="desk-copy">
					<h2>
						{reading
							? "Continue reading"
							: finished
								? "Finished reading"
								: "Book details"}
					</h2>
					<div className="desk-title">
						<h3>
							<a onClick={openLink} href={"/book/" + story.id}>
								{story.title}
							</a>
						</h3>
						<span>{story.author}</span>
					</div>
				</div>
				<p>{synopses[story.bookId] ?? story.hook}</p>
				<div className="desk-actions">
					{(reading || finished) && (
						<div className="book-progress">
							<span>
								Last read{" "}
								{new Date(lastReadAt(entry)).toLocaleDateString(undefined, {
									month: "short",
									day: "numeric",
								})}
							</span>
							<strong>
								{stats.sourcePercent !== null
									? percent(book) + "% read"
									: stats.available
										? stats.read + " / " + stats.available + " paragraphs"
										: stats.count + " / " + stats.ideas + " ideas"}
							</strong>
							<progress
								max={100}
								value={percent(book)}
								aria-label="Reading progress"
							/>
						</div>
					)}
					<div className="desk-controls">
						<a className="desk-read" href={href} onClick={openLink}>
							{label}
							<ArrowRight aria-hidden="true" />
						</a>
						{full && import.meta.env?.VITE_RIFFLE_READER_ONLY !== "true" && (
							<a
								className="desk-listen"
								href={base + (volume?.position ?? 0) + "?listen"}
								onClick={openLink}
							>
								<Headphones /> Listen
							</a>
						)}
					</div>
					<details className="book-record">
						<summary>
							{stats.count} / {stats.ideas} ideas explored · {saved.length}{" "}
							saved {saved.length === 1 ? "idea" : "ideas"}
							<ChevronDown aria-hidden="true" />
						</summary>
						{saved.map((item) => (
							<div key={item.id}>
								<a
									href={(isPrepared(item) ? "/idea/" : "/read/") + item.id}
									onClick={openLink}
								>
									{"chapter" in item ? item.chapter : item.action}
								</a>
								<button
									type="button"
									onClick={() =>
										update((value) => ({
											...value,
											saved: toggle(value.saved, item.id),
										}))
									}
								>
									Unsave
								</button>
							</div>
						))}
						{entry && (
							<small>
								{finished ? "Finished" : "Last opened"}{" "}
								{new Date(entry.completed ?? entry.at).toLocaleDateString()}
								{volume && " · Paragraph " + (volume.position + 1)}
							</small>
						)}
						<div>
							<ManageBook
								bookId={story.bookId}
								liked={liked}
								history={!!entry}
							/>
						</div>
					</details>
				</div>
			</div>
		</section>
	);
}

export function LibraryView({
	search,
	initial = "",
	backdrop = false,
	data,
	stories,
}: {
	search?: React.ReactNode;
	initial?: string | undefined;
	backdrop?: boolean;
	data: ReaderData;
	stories: readonly Story[];
}) {
	const [filter, setFilter] = useState<(typeof filters)[number]>("All");
	const [query, setQuery] = useState("");
	const [sort, setSort] = useState<keyof typeof sorts>("Recently read");
	const [selected, choose] = useState(initial);
	const top = useRef<HTMLDivElement>(null);
	const { owner, shelf: personal } = usePrivateShelf(!backdrop);
	const [, bump] = useState(0);
	useEffect(() => {
		const sync = () => bump((n) => n + 1);
		window.addEventListener("private-marks", sync);
		return () => window.removeEventListener("private-marks", sync);
	}, []);
	const notebook = useNotes();
	const [showNotes, showNotebook] = useState<{ book: string }>();
	const counts = new Map<string, number>();
	for (const { book } of notebook?.notes ?? [])
		counts.set(book, (counts.get(book) ?? 0) + 1);
	const catalog = useMemo(
		() => collection(data, stories, notebook?.notes),
		[data, stories, notebook],
	);
	const books: LibraryBook[] = personal
		? [...catalog, ...privateBooks(owner, personal.items)].sort(
				sorts["Recently read"],
			)
		: catalog;
	const shelf = useMemo(
		() =>
			books
				.filter(
					(b) =>
						b.private ||
						b.finished ||
						b.reading ||
						notebook?.notes.some((n) => n.book === b.story.bookId),
				)
				.reverse(),
		[books, notebook],
	);
	const current =
		books.find((b) => b.story.bookId === selected) ?? shelf.at(-1);
	const matches = books
		.filter(
			({ story, reading, finished, liked, saved }) =>
				({
					All: true,
					Reading: reading,
					Finished: finished,
					Liked: liked,
					Saved: saved.length > 0,
					Notes: counts.has(story.bookId),
				})[filter] &&
				(story.title + " " + story.author)
					.toLowerCase()
					.includes(query.trim().toLowerCase()),
		)
		.sort(sorts[sort]);
	const imports =
		prepared && import.meta.env?.VITE_RIFFLE_READER_ONLY !== "true";
	return (
		<div
			className="library"
			data-arrival={(initial && current?.story.bookId === initial) || undefined}
			ref={top}
			tabIndex={-1}
		>
			<header>
				<h1>Library</h1>
				<div className="library-tools">
					{search}
					<a
						className="primary"
						href={imports ? "/imports" : "/discover"}
						onClick={openLink}
					>
						<Plus />
						Add a book
					</a>
				</div>
				<p>
					{books.length} {books.length === 1 ? "book" : "books"} ·{" "}
					{books.filter((b) => b.finished).length} finished ·{" "}
					{books.filter((b) => b.reading).length} in progress
				</p>
			</header>
			<Bookshelf
				books={shelf}
				selected={current?.story.bookId ?? ""}
				choose={choose}
			/>
			{current?.private ? (
				<PrivateDesk key={current.story.bookId} book={current} />
			) : (
				current && <ReadingDesk key={current.story.bookId} book={current} />
			)}
			{current && notebook && !backdrop && (
				<NoteList
					title={current.story.title}
					reveal={
						showNotes?.book === current.story.bookId ? showNotes : undefined
					}
					key={"notes:" + notebook.owner + ":" + current.story.bookId}
					owner={notebook.owner}
					notes={notebook.notes.filter((n) => n.book === current.story.bookId)}
					edition={
						current.private
							? current.story.bookId
							: isPrepared(current.story)
								? current.story.editionId
								: ""
					}
					idea={current.private ? undefined : current.story.id}
				/>
			)}
			<section className="collection" aria-label="Your collection">
				<div className="collection-tools">
					<h2>Your collection</h2>
					<div className="library-filters">
						{filters.map((item) => (
							<button
								key={item}
								type="button"
								aria-pressed={item === filter}
								onClick={() => setFilter(item)}
							>
								{item}
							</button>
						))}
					</div>

					<label>
						<Search />
						<input
							aria-label="Search by title or author"
							type="search"
							placeholder="Search"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
						/>
					</label>
					<label title={sort}>
						<ArrowUpDown />
						<select
							aria-label="Sort collection"
							value={sort}
							onChange={(e) => setSort(e.target.value as keyof typeof sorts)}
						>
							{Object.keys(sorts).map((s) => (
								<option key={s}>{s}</option>
							))}
						</select>
					</label>
				</div>
				<div className="cover-grid">
					{matches.map(({ story }) => (
						<button
							key={story.bookId}
							type="button"
							aria-label={story.title + " by " + story.author}
							onClick={() => {
								choose(story.bookId);
								if (filter === "Notes") {
									showNotebook({ book: story.bookId });
									return;
								}
								showNotebook(undefined);
								top.current?.focus({ preventScroll: true });
								top.current?.scrollIntoView({ block: "start" });
							}}
						>
							<Jacket story={story} />
							<strong>{story.title}</strong>
							<span>
								{filter === "Notes"
									? counts.get(story.bookId) === 1
										? "1 note"
										: counts.get(story.bookId) + " notes"
									: story.author}
							</span>
						</button>
					))}
				</div>
				{!matches.length && (
					<div className="no-books">
						{query.trim()
							? "No matches. Try another title or author."
							: filter === "Notes"
								? "Select a passage in the reader and choose Add note."
								: "No books here yet"}
					</div>
				)}
			</section>
		</div>
	);
}
