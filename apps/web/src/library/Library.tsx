import { prepared } from "../account/port";
import { useEffect, useState } from "react";
import { resume, type Position } from "../reader/positions";
import { BookLink } from "../feed/Card";
import { isPrepared, type Story } from "@riffle/core/catalog";
import { openLink } from "../navigation";
import { erase, update, useSession } from "./session";
import { metrics, toggle, type ReaderData } from "@riffle/core/library";

export function ResumeLink({ story }: { story: Story }) {
	const volume = useSession().data.history[story.bookId]?.volume;
	const [position, setPosition] = useState<Position>();
	useEffect(() => {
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
	}, [story]);
	if (story.credit !== "Original") return null;
	if (isPrepared(story) && volume?.edition === story.editionId)
		return (
			<a
				className="pill"
				onClick={openLink}
				href={"#/volume/" + story.id + "/" + volume.position}
			>
				Resume book · ¶ {volume.position + 1}
			</a>
		);
	return (
		<a
			className="pill"
			onClick={openLink}
			href={
				position
					? "#/source/" + position.id + "/" + position.paragraph
					: "#/read/" + story.id
			}
		>
			{position ? "Resume · ¶ " + position.paragraph : "Read again"}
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
	return (
		<>
			<h1>Library</h1>
			{prepared && (
				<div className="actions">
					<a href="#/room" className="primary" onClick={openLink}>
						Reading room · All books
					</a>
					<a className="pill" href="#/imports" onClick={openLink}>
						Private books
					</a>
				</div>
			)}
			<div className="actions">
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
				<p>No books here yet. Open a story or save an idea in Discover.</p>
			)}
			{books.map((book) => {
				const entry = data.history[book.bookId];
				const last = stories.find((item) => item.id === entry?.last) ?? book;
				const stats = metrics(last, entry);
				const saved = stories.filter(
					(item) => item.bookId === book.bookId && data.saved.includes(item.id),
				);
				return (
					<article className="shelf" key={book.bookId}>
						<BookLink story={last} />
						{entry && (
							<>
								<div className="fine">
									{entry.completed ? "Completed" : "Last opened"}{" "}
									{new Date(entry.completed ?? entry.at).toLocaleString()}
								</div>
								<div>
									{stats.count} / {stats.ideas} ideas explored ·{" "}
									{stats.ideasPercent}%
								</div>
								{stats.sourcePercent !== null ? (
									<div>{stats.sourcePercent}% of book read</div>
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
									<a href={"#/read/" + item.id} onClick={openLink}>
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
							{entry && <ConfirmErase bookId={book.bookId} />}
							{data.likes.includes(book.bookId) && (
								<button
									type="button"
									className="pill"
									onClick={() =>
										update((value) => ({
											...value,
											likes: toggle(value.likes, book.bookId),
										}))
									}
								>
									Unlike book
								</button>
							)}
						</div>
					</article>
				);
			})}
		</>
	);
}
