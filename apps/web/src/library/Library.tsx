import { coverUrl } from "../feed/covers";
import { LibraryBig, BookPlus } from "lucide-react";
import { CurrentBook } from "./ContinueShelf";
import { prepared } from "../account/port";
import { useEffect, useState } from "react";
import { resume, type Position } from "../reader/positions";
import { BookLink } from "../feed/Card";
import { isPrepared, type Story } from "@riffle/core/catalog";
import { openLink } from "../navigation";
import { erase, update, useSession } from "./session";
import {
	metrics,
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
			href: "#/volume/" + story.id + "/" + savedVolume.position + "?resume",
			label: "Resume book · ¶ " + (savedVolume.position + 1),
		};
	if (lookup && position)
		return {
			href: "#/source/" + position.id + "/" + position.paragraph,
			label: "Resume · ¶ " + position.paragraph,
		};
	return { href: "#/read/" + story.id, label: "Read again" };
}

export function ResumeLink({ story }: { story: Story }) {
	const entry = useSession().data.history[story.bookId];
	const target = useResumeTarget(story, entry);
	if (story.credit !== "Original") return null;
	return (
		<a className="pill" onClick={openLink} href={target.href}>
			{target.label}
		</a>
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
		<div role="group" aria-label="Confirm deletion" className="sample">
			<strong>
				{bookId ? "Remove this book’s history?" : "Clear all reading history?"}
			</strong>
			<div>
				Progress, resume points, recall attempts and derived interests will be
				removed. Likes and saved ideas stay.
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
		</div>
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
	"Discovered",
	"Current",
	"Completed",
	"Liked",
	"Saved",
] as const;
export function uniqueBooks(stories: readonly Story[]) {
	return [...new Map(stories.map((item) => [item.bookId, item])).values()];
}
export function LibraryView({
	data,
	stories,
}: {
	data: ReaderData;
	stories: readonly Story[];
}) {
	const [filter, setFilter] = useState<(typeof filters)[number]>("All");
	const eligible = stories.filter((story) => {
		const entry = data.history[story.bookId];
		const saved = data.saved.includes(story.id),
			liked = data.likes.includes(story.bookId);
		switch (filter) {
			case "Saved":
				return saved;
			case "Liked":
				return liked;
			case "All":
				return !!entry || saved || liked;
			case "Completed":
				return !!entry?.completed;
			case "Current":
				return (
					!!entry &&
					!entry.completed &&
					(!!entry.volume || metrics(story, entry).units > 0)
				);
			case "Discovered":
				return !!entry && !entry.volume && metrics(story, entry).units === 0;
		}
	});
	const books = uniqueBooks(eligible).sort(
		(a, b) =>
			(data.history[b.bookId]?.at ?? 0) - (data.history[a.bookId]?.at ?? 0),
	);
	const current = books
		.flatMap((book) => {
			if (filter !== "All" && filter !== "Current") return [];
			const entry = data.history[book.bookId];
			const volume = entry?.volume;
			if (!entry || entry.completed || !volume) return [];
			const last = stories.find((item) => item.id === entry.last) ?? book;
			if (
				!isPrepared(last) ||
				last.access !== "complete" ||
				volume.edition !== last.editionId
			)
				return [];
			return [{ story: last, entry, volume }];
		})
		.sort((a, b) => b.volume.at - a.volume.at);
	const active = new Set(current.map((row) => row.story.bookId));
	const rest = books.filter((book) => !active.has(book.bookId));
	return (
		<>
			<div className="library-head">
				<h1>Library</h1>
				{prepared && (
					<div className="library-links">
						<a href="#/room" onClick={openLink}>
							<LibraryBig aria-hidden="true" />
							Reading room
						</a>
						{import.meta.env?.VITE_RIFFLE_READER_ONLY !== "true" && (
							<a href="#/imports" onClick={openLink}>
								<BookPlus aria-hidden="true" />
								Add your own book
							</a>
						)}
					</div>
				)}
			</div>
			<div className="actions library-filters">
				{filters.map((item) => (
					<button
						key={item}
						type="button"
						className="pill"
						aria-pressed={item === filter}
						onClick={() => setFilter(item)}
					>
						{item}
					</button>
				))}
			</div>
			{!books.length && (
				<div className="empty-shelf">
					<LibraryBig aria-hidden="true" />
					<h2>No books here yet</h2>
					<p>Open a story or save an idea in Discover.</p>
					<a className="primary" href="#/discover" onClick={openLink}>
						Explore books
					</a>
				</div>
			)}
			{current.length > 0 && (
				<>
					<h2>Continue reading</h2>
					{current.map(({ story, entry, volume }) => (
						<CurrentBook
							key={story.bookId}
							story={story}
							entry={entry}
							volume={volume}
						>
							<ManageBook
								bookId={story.bookId}
								liked={data.likes.includes(story.bookId)}
							/>
						</CurrentBook>
					))}
					{rest.length > 0 && <h2>More in your library</h2>}
				</>
			)}
			{rest.map((book) => {
				const entry = data.history[book.bookId];
				const last = stories.find((item) => item.id === entry?.last) ?? book;
				const stats = metrics(last, entry);
				const saved = stories.filter(
					(item) => item.bookId === book.bookId && data.saved.includes(item.id),
				);
				return (
					<article className="shelf" key={book.bookId}>
						<BookLink
							story={last}
							print={isPrepared(last) ? coverUrl(last.bookId) : undefined}
						/>
						{entry && (
							<>
								<div className="fine">
									{entry.completed ? "Completed" : "Last opened"}{" "}
									<time
										title={new Date(
											entry.completed ?? entry.at,
										).toLocaleString()}
									>
										{new Date(entry.completed ?? entry.at).toLocaleDateString(
											undefined,
											{ month: "short", day: "numeric", year: "numeric" },
										)}
									</time>
								</div>
								<div>
									{stats.count} / {stats.ideas} ideas explored ·{" "}
									{stats.ideasPercent}%
								</div>
								{stats.sourcePercent !== null ? (
									<div className="shelf-progress">
										<progress
											max={100}
											value={stats.sourcePercent}
											aria-label="Book progress"
										/>
										{stats.sourcePercent}% of book read
									</div>
								) : stats.available > 0 ? (
									<div>
										{stats.read} / {stats.available} available paragraphs read
									</div>
								) : (
									<div>Editorial retellings only</div>
								)}
							</>
						)}
						{filter === "Saved" &&
							saved.map((item) => (
								<div className="actions" key={item.id}>
									<a
										href={(isPrepared(item) ? "#/idea/" : "#/read/") + item.id}
										onClick={openLink}
									>
										{"prepared" in item ? item.chapter : item.action}
									</a>
									<button
										className="pill"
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
						<div className="actions">
							{entry && (stats.units > 0 || entry.volume) && (
								<ResumeLink story={last} />
							)}{" "}
							<ManageBook
								bookId={book.bookId}
								liked={data.likes.includes(book.bookId)}
								history={!!entry}
							/>
						</div>
					</article>
				);
			})}
		</>
	);
}
