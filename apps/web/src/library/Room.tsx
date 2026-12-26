import { coverUrl } from "../feed/covers";
import { useState } from "react";
import { allStories } from "@riffle/core/catalog";
import { BookLink } from "../feed/Card";
import { openLink } from "../navigation";
import { uniqueBooks } from "./Library";
import "./room.css";

const prompts = [
	{
		format: "Plot hook",
		title: "A ride in the rain",
		body: "Mrs. Bennet has a carriage and a daughter with a dinner invitation. Why send Jane on horseback?",
		id: "pride-and-prejudice-v1-5",
	},
	{
		format: "Hot take",
		title: "Reading is an act of rebellion",
		body: "In the Reed household, Jane’s decision to open a book challenges who gets to claim a place in the family.",
		id: "jane-eyre-v1-1",
	},
	{
		format: "Challenge",
		title: "Make a pin from scratch",
		body: "Name every step you’d need to turn wire into a pin. Where would you divide the work?",
		id: "the-wealth-of-nations-v1-1",
	},
	{
		format: "Question",
		title: "Who gets the last word?",
		body: "When did a stranger’s opinion last change how you saw yourself?",
		id: "meditations-v1-28",
	},
];
function source(id: string) {
	const item = allStories.find((s) => s.id === id);
	return (
		item && (
			<a
				className="room-source"
				href={"#/source/" + item.id + "/1"}
				onClick={openLink}
			>
				{item.title} · {item.author} <span aria-hidden="true">↗</span>
			</a>
		)
	);
}
const prince = "the-prince-v1-19",
	marcus = "meditations-v1-13";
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
					className="pill"
					onClick={() => {
						document.getElementById("titles")?.focus();
					}}
				>
					Browse all books ↓
				</button>
			</header>
			<article className="debate">
				<small>Dilemma · Imagined conversation</small>
				<h2>Can a good leader use fear?</h2>
				<div className="fine">
					AI-written dialogue inspired by two books. These lines are fictional.
				</div>
				{source(prince) && source(marcus) ? (
					<>
						<p>
							<strong>Machiavelli</strong> If their affection fails, what will
							keep them loyal? I’d risk fear, so long as I could avoid hatred.
						</p>
						{source(prince)}
						<p>
							<strong>Marcus Aurelius</strong> If you answer cruelty with
							cruelty, who have you become?
						</p>
						{source(marcus)}
						<fieldset>
							<legend>Which would you choose?</legend>
							<div className="actions">
								{["Deterrence", "Restraint", "Neither"].map((option) => (
									<button
										className="pill"
										type="button"
										key={option}
										aria-pressed={vote === option}
										onClick={() => setVote(vote === option ? "" : option)}
									>
										{option}
									</button>
								))}
							</div>
							<div className="fine" role="status">
								{vote ? "You chose " + vote + ". " : ""}This poll stays on this
								page and never changes likes.
							</div>
						</fieldset>
					</>
				) : (
					<p>Both sources must be available for this conversation.</p>
				)}
			</article>
			<h2>Four ways into a book</h2>
			<small>AI-written prompts · Follow each link to the original text.</small>
			<div className="room-prompts">
				{prompts.map(
					(p) =>
						source(p.id) && (
							<article className="shelf" key={p.id}>
								<small>{p.format}</small>
								<h3>{p.title}</h3>
								<p>{p.body}</p>
								{source(p.id)}
							</article>
						),
				)}
			</div>
			<h2>Browse all books</h2>
			<label>
				Title or author
				<input
					type="search"
					id="titles"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
				/>
			</label>
			<div role="status">
				{books.length === 0
					? "No matches. Try another title or author."
					: books.length + " available"}
			</div>
			<div className="room-books">
				{books.map((b) => (
					<article className="shelf" key={b.bookId}>
						<BookLink story={b} print={coverUrl(b.bookId)} />
					</article>
				))}
			</div>
		</div>
	);
}
