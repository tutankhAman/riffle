import { artUrl } from "../feed/art";
import { Check, ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { preload } from "react-dom";
import { allStories, isPrepared, type Story } from "@riffle/core/catalog";
import { genres, labelsFor, type Genre } from "@riffle/core/library";
import { coverUrl } from "../feed/covers";

function groupBooks() {
	const books = new Map<string, Story>();
	for (const story of allStories)
		if (!books.has(story.bookId)) books.set(story.bookId, story);
	return genres.map((genre) => ({
		genre,
		books: Array.from(books.values()).filter((story) =>
			labelsFor(story).includes(genre),
		),
	}));
}

function artwork(book: Story) {
	return isPrepared(book) ? coverUrl(book.bookId) : book.cover;
}

// Use the card transition to load the covers without holding up the form.
export function preloadGenreCovers() {
	for (const { books } of groupBooks()) {
		for (const book of books.slice(0, 3)) {
			const src = artwork(book);
			if (src) preload(src, { as: "image" });
		}
	}
}

export function Genres({
	value,
	change,
}: {
	value: Genre[];
	change: (next: Genre[]) => void;
}) {
	const shelves = useMemo(groupBooks, []);
	const [titles, show] = useState(false);
	return (
		<section className="setup-genres">
			<div className="setup-question">
				<h2>What do you like to read?</h2>
				<button
					type="button"
					aria-expanded={titles}
					onClick={() => show(!titles)}
				>
					{titles ? "Hide titles" : "Show titles"}
					<ChevronDown aria-hidden="true" />
				</button>
			</div>
			<p>Pick as many genres as you like to shape your Discover feed.</p>
			<div className="genre-grid">
				{shelves.map(({ genre, books }) => {
					const selected = value.includes(genre);
					return (
						<button
							key={genre}
							type="button"
							className="genre-choice"
							aria-label={genre}
							aria-description={books.map((book) => book.title).join(", ")}
							aria-pressed={selected}
							onClick={() =>
								change(
									selected
										? value.filter((g) => g !== genre)
										: [...value, genre],
								)
							}
						>
							<span className="genre-art" aria-hidden="true">
								{books.slice(0, 3).map((book) => (
									<span
										className="genre-book"
										key={book.bookId}
										title={book.title}
									>
										<span>{book.title}</span>
										<img
											src={artwork(book)}
											decoding="async"
											alt={book.title}
											draggable={false}
											onError={(event) => {
												const image = event.currentTarget;
												const original =
													isPrepared(book) && artUrl(book.bookId, "covers");
												if (original && image.src !== original)
													image.src = original;
												else image.hidden = true;
											}}
										/>
									</span>
								))}
								{!books.length && <span className="genre-empty">Aa</span>}
								{selected && (
									<span className="genre-tick">
										<Check />
									</span>
								)}
							</span>
							<span>{genre}</span>
							{titles && (
								<span className="genre-titles">
									{books.map((book) => (
										<span key={book.bookId}>{book.title}</span>
									))}
								</span>
							)}
						</button>
					);
				})}
			</div>
		</section>
	);
}
