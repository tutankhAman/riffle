import { allStories, isPrepared, type Story } from "@riffle/core/catalog";
import { dayKey, summary } from "@riffle/core/library";
import { Bookmark, Clock3, Flame } from "lucide-react";
import { useState } from "react";
import { uniqueBooks } from "../library/Library";
import { useSession } from "../library/session";
import { coverUrl } from "./covers";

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
	stories: readonly Story[];
	index: number;
	go: (story: Story) => void;
}) {
	const [preview, setPreview] = useState<Story>();
	const seen = new Set([stories[index]?.bookId]);
	const upcoming: Story[] = [];
	for (const story of stories.slice(index + 1)) {
		if (seen.has(story.bookId)) continue;
		seen.add(story.bookId);
		upcoming.push(story);
		if (upcoming.length === 3) break;
	}
	const featured = preview ?? upcoming[0];
	return (
		<div className="discover-margin">
			<aside className="discover-aside" aria-label="Discovery and reading">
				{featured && (
					<section aria-label="Up next">
						<div className="aside-heading">Up next</div>
						<div
							className="upcoming-books"
							onMouseLeave={() => setPreview(undefined)}
						>
							{upcoming.map((book) => (
								<button
									type="button"
									key={book.id}
									aria-label={`Jump to ${book.title} by ${book.author}`}
									onMouseEnter={() => setPreview(book)}
									onFocus={() => setPreview(book)}
									onBlur={() => setPreview(undefined)}
									onClick={() => go(book)}
								>
									<img
										src={isPrepared(book) ? coverUrl(book.bookId) : book.cover}
										alt=""
										loading="lazy"
									/>
								</button>
							))}
						</div>
						<div className="upcoming-caption">
							{upcoming.map((book) => (
								<div key={book.id} aria-hidden={book !== featured}>
									<strong>{book.title}</strong>
									<p>{book.author}</p>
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
