import { ArrowDown, ArrowUpRight, Search } from "lucide-react";
import { Jacket } from "./Bookshelf";
import { coverUrl } from "../feed/covers";
import { useState } from "react";
import { allStories } from "@riffle/core/catalog";
import { BookLink } from "../feed/Card";
import { openLink } from "../navigation";
import { uniqueBooks } from "./Library";
import "./room.css";

const prompts = [
	{
		title: "A ride in the rain",
		body: "Mrs. Bennet has a carriage and a daughter with a dinner invitation. Why send Jane on horseback?",
		id: "pride-and-prejudice-v1-5",
	},
	{
		title: "Reading is an act of rebellion",
		body: "In the Reed household, Jane’s decision to open a book challenges who gets to claim a place in the family.",
		id: "jane-eyre-v1-1",
	},
	{
		title: "Make a pin from scratch",
		body: "Name every step you’d need to turn wire into a pin. Where would you divide the work?",
		id: "the-wealth-of-nations-v1-1",
	},
	{
		title: "Who gets the last word?",
		body: "When did a stranger’s opinion last change how you saw yourself?",
		id: "meditations-v1-28",
	},
];
const discussion = [
	{
		id: "the-prince-v1-19",
		body: "If their affection fails, what will keep them loyal? I’d risk fear, so long as I could avoid hatred.",
	},
	{
		id: "meditations-v1-13",
		body: "If you answer cruelty with cruelty, who have you become?",
	},
];
function passage(id: string) {
	return allStories.find((story) => story.id === id);
}
export default function Room() {
	const [vote, setVote] = useState("");
	const [search, setSearch] = useState("");
	const books = uniqueBooks(allStories).filter((book) =>
		(book.title + " " + book.author)
			.toLowerCase()
			.includes(search.trim().toLowerCase()),
	);
	return (
		<div className="room">
			<header>
				<h1>Reading room</h1>
				<button
					type="button"
					aria-label="Browse all books"
					onClick={() => document.getElementById("titles")?.focus()}
				>
					<span>Browse all books</span>
					<span>All books</span> <ArrowDown aria-hidden="true" />
				</button>
			</header>
			<section className="debate">
				<h2>Can a good leader use fear?</h2>
				<small>AI-written dialogue. These lines are fictional.</small>
				{discussion.every((item) => passage(item.id)) ? (
					<>
						{discussion.map(({ id, body }) => {
							const story = passage(id);
							if (!story) return null;
							return (
								<article key={id}>
									<Jacket story={story} />
									<div>
										<h3>{story.author}</h3>
										<p>{body}</p>
										<a
											className="room-source"
											href={"#/source/" + id + "/1"}
											onClick={openLink}
										>
											{story.title}
											<ArrowUpRight aria-hidden="true" />
										</a>
									</div>
								</article>
							);
						})}
						<fieldset>
							<legend>Which would you choose?</legend>
							<div className="room-options">
								{["Deterrence", "Restraint", "Neither"].map((option) => (
									<button
										key={option}
										type="button"
										aria-pressed={vote === option}
										onClick={() => setVote(vote === option ? "" : option)}
									>
										{option}
									</button>
								))}
							</div>
							<small role="status">
								{vote ? "You chose " + vote + ". " : ""}Your choice stays on
								this page.
							</small>
						</fieldset>
					</>
				) : (
					<p>Both sources must be available for this conversation.</p>
				)}
			</section>
			<section>
				<h2>More to explore</h2>
				<small>AI-written prompts with links to the original text.</small>
				<div className="room-prompts">
					{prompts.map(({ id, title, body }) => {
						const story = passage(id);
						return (
							story && (
								<article key={id}>
									<h3>{title}</h3>
									<p>{body}</p>
									<a
										className="room-source"
										href={"#/source/" + id + "/1"}
										onClick={openLink}
									>
										{story.title}
										<ArrowUpRight aria-hidden="true" />
									</a>
								</article>
							)
						);
					})}
				</div>
			</section>
			<section>
				<div className="room-catalog">
					<h2>All books</h2>
					<label>
						<Search aria-hidden="true" />
						<input
							type="search"
							placeholder="Title or author"
							aria-label="Title or author"
							id="titles"
							value={search}
							onChange={(e) => setSearch(e.target.value)}
						/>
					</label>
				</div>
				<small role="status">
					{books.length === 0
						? "No matches. Try another title or author."
						: books.length + " available"}
				</small>
				<div className="room-books">
					{books.map((b) => (
						<article className="shelf" key={b.bookId}>
							<BookLink story={b} print={coverUrl(b.bookId)} />
						</article>
					))}
				</div>
			</section>
		</div>
	);
}
