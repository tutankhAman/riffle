import { allStories, isPrepared, type Story } from "@riffle/core/catalog";
import { dayKey, summary } from "@riffle/core/library";
import { Bookmark, Clock3, Flame } from "lucide-react";
import { useState } from "react";
import { uniqueBooks } from "../library/targets";
import { useSession } from "../library/session";
import { coverUrl } from "./covers";

import type { Slot } from "./PrivateCard";
import type { RecallSlot } from "./useRecallSlot";
import { PrivateCover } from "../library/PrivateCover";
import { defaults } from "../library/private";

type Entry = Story | Slot;
function info(entry: Entry) {
	return "idea" in entry
		? {
				bookId: entry.item.id,
				title: entry.item.title,
				author: entry.item.details?.author || "",
			}
		: entry;
}

function ReadingActivity() {
	const { data } = useSession();
	const now = new Date();
	const books = uniqueBooks(allStories);
	const { streak } = summary(data, books, now);
	const today = dayKey(now);
	const minutes = Math.floor(
		books.reduce(
			(total, book) => total + (data.history[book.bookId]?.days[today] ?? 0),
			0,
		) / 60_000,
	);
	return (
		<dl className="reading-stats" aria-label="Reading activity">
			{[
				{ label: "Minutes read today", Icon: Clock3, value: minutes },
				{ label: "Day streak", Icon: Flame, value: streak },
				{ label: "Saved ideas", Icon: Bookmark, value: data.saved.length },
			].map(({ label, Icon, value }) => (
				<div key={label}>
					<dt>{label}</dt>
					<dd>
						<Icon aria-hidden="true" />
						{value}
					</dd>
				</div>
			))}
		</dl>
	);
}

export function DiscoverAside({
	stories,
	index,
	go,
}: {
	stories: readonly (Entry | RecallSlot)[];
	index: number;
	go: (story: Entry) => void;
}) {
	const [preview, setPreview] = useState<Entry>();
	const current = stories[index];
	if (!current || "recallStory" in current) return null;
	const seen = new Set([info(current).bookId]);
	const upcoming: Entry[] = [];
	let nextIdea: Slot | undefined;
	for (let i = index + 1; i < stories.length; i++) {
		const entry = stories[i]!;
		if ("recallStory" in entry) continue;
		if ("idea" in entry) nextIdea ??= entry;
		const id = info(entry).bookId;
		if (seen.has(id)) continue;
		seen.add(id);
		upcoming.push(entry);
		if (upcoming.length === 3) break;
	}
	const sameBook = !upcoming.length && nextIdea;
	if (sameBook) upcoming.push(sameBook);
	const featured =
		preview && upcoming.includes(preview) ? preview : upcoming[0];
	const caption = (entry: Entry) =>
		sameBook && "idea" in entry
			? { title: entry.idea.topic, author: "Idea " + (entry.number + 1) }
			: info(entry);
	return (
		<div className="discover-margin">
			<aside className="discover-aside" aria-label="Discovery and reading">
				{featured && (
					<section aria-label="Up next">
						<div className="aside-heading">
							{sameBook ? "Next idea" : "Up next"}
						</div>
						<div
							className="upcoming-books"
							onMouseLeave={() => setPreview(undefined)}
						>
							{upcoming.map((book) => (
								<button
									type="button"
									key={book.id}
									aria-label={
										sameBook
											? `Next idea: ${caption(book).title}`
											: `Jump to ${caption(book).title} by ${caption(book).author}`
									}
									onMouseEnter={() => setPreview(book)}
									onFocus={() => setPreview(book)}
									onBlur={() => setPreview(undefined)}
									onClick={() => go(book)}
								>
									{"idea" in book ? (
										<PrivateCover
											details={book.item.details ?? defaults(book.item.title)}
										/>
									) : (
										<img
											src={
												isPrepared(book) ? coverUrl(book.bookId) : book.cover
											}
											alt=""
											loading="lazy"
										/>
									)}
								</button>
							))}
						</div>
						<div className="upcoming-caption">
							{upcoming.map((book) => (
								<div key={book.id} aria-hidden={book !== featured}>
									<strong>{caption(book).title}</strong>
									<p>{caption(book).author}</p>
								</div>
							))}
						</div>
					</section>
				)}
				<ReadingActivity />
			</aside>
		</div>
	);
}
