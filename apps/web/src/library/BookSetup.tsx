import { goTo } from "../navigation";
import { narrationLanguages, narrationLocales } from "@riffle/core/languages";
import { privateProgress } from "../reader/bookmark";
import { useId, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { cardCount, genres, type Details } from "@riffle/core/imports";
import { defaults, request, status, type Item } from "./private";
import { PrivateCover } from "./PrivateCover";
import { findCover, imageCover } from "./artwork";
import "./bookSetup.css";

export function BookSetup({
	item,
	initial,
	owner,
	canAnalyze,
	onCards,
	close,
}: {
	item: Item;
	initial: Details;
	owner: string;
	canAnalyze: boolean;
	onCards: () => void;
	close: () => void;
}) {
	const [d, set] = useState(initial);
	const coverTools = useId();
	const [editingCover, editCover] = useState(false);
	const [choose, next] = useState(false);
	const [busy, wait] = useState(false);
	const [message, say] = useState("");
	const [error, fail] = useState("");
	const ready = item.stage === "ready";
	const done = item.cardInfo?.status === "ready";
	const count = cardCount(item.pages);
	const progress = privateProgress(owner, item.id, item.total);
	async function cover(file?: File) {
		wait(true);
		say("");
		fail("");
		try {
			const update = await (file ? imageCover(file) : findCover(d));
			set({ ...d, ...update });
			say(
				file
					? "Cover updated."
					: "Found on Open Library. Check the edition before continuing.",
			);
		} catch {
			say(
				file
					? "Choose a JPG, PNG or WebP under 8 MB."
					: "No cover found. You can keep this one or upload your own.",
			);
		} finally {
			wait(false);
		}
	}
	async function save(cards: boolean) {
		wait(true);
		fail("");
		try {
			await request(
				owner,
				item.id +
					"/details" +
					(done && cards ? "?more=" + (progress?.ordinal ?? 0) : ""),
				{
					method: "POST",
					headers: cards ? { "x-card-consent": "sarvam" } : {},
					body: JSON.stringify(d),
				},
			);
			if (cards) onCards();
			else if (item.stage === "review") goTo("/imports/" + item.id + "/review");
			else if (!item.cardInfo) goTo("/imports/" + item.id);
			else goTo("/library/" + item.id);
		} catch {
			fail("Couldn’t save this book. Check your connection and try again.");
		} finally {
			wait(false);
		}
	}

	const offerCards = !done || (progress && item.cardInfo!.target < count + 10);
	const pages = (
		<>
			About {item.pages} {item.pages === 1 ? "page" : "pages"}
		</>
	);
	return (
		<section className="setup-book">
			{choose ? (
				<div className="setup-choice">
					<div className="book-proof">
						<PrivateCover details={d} />
						<p>
							{d.title}
							{d.author && " · " + d.author}
						</p>
					</div>
					<h1>How would you like to read?</h1>
					<div className="setup-actions">
						{offerCards && (
							<button
								className="read-choice with-cards"
								type="button"
								disabled={!canAnalyze || busy}
								onClick={() => void save(true)}
							>
								<strong>
									{done
										? "5 more cards from your reading"
										: item.cardInfo
											? "Retry cards"
											: "Read with Riffle"}
								</strong>
								<ArrowRight aria-hidden="true" size={19} />
								<span>
									{item.cardInfo
										? status(item)
										: count +
											" private cards with passages and questions to help you remember."}
								</span>
							</button>
						)}
						<button
							className="read-choice"
							type="button"
							disabled={busy}
							onClick={() => void save(false)}
						>
							<strong>{item.cardInfo ? "Save details" : "Just read"}</strong>
							<ArrowRight aria-hidden="true" size={19} />
							<span>
								{item.cardInfo
									? "Keep your existing cards."
									: "Open the book without creating cards."}
							</span>
						</button>
					</div>
					{offerCards && (
						<p className="setup-note">
							{canAnalyze
								? "Creating cards sends the title, genre and selected passages to Sarvam 105B. You can read while your cards are created."
								: "Card creation is offline. You can still read this book."}
						</p>
					)}
					<button
						className="setup-back"
						type="button"
						disabled={busy}
						onClick={() => {
							fail("");
							next(false);
						}}
					>
						Back to details
					</button>
				</div>
			) : (
				<form
					onSubmit={(e) => {
						e.preventDefault();
						if (ready) {
							next(true);
							say("");
							editCover(false);
						} else if (item.stage === "review") void save(false);
					}}
				>
					<h1 className="setup-label">Confirm the details</h1>
					<fieldset disabled={busy}>
						<div className="book-proof">
							<PrivateCover details={d} />
							<button
								type="button"
								className="setup-change"
								aria-expanded={editingCover}
								aria-controls={coverTools}
								onClick={() => editCover(!editingCover)}
							>
								Change cover <ChevronDown size={15} aria-hidden="true" />
							</button>
						</div>
						<div id={coverTools} className="setup-tools" hidden={!editingCover}>
							<label className="swap">
								Upload cover
								<input
									type="file"
									accept="image/jpeg,image/png,image/webp"
									onChange={(e) => {
										const file = e.target.files?.[0];
										if (file) void cover(file);
										e.target.value = "";
									}}
								/>
							</label>
							{d.cover && (
								<button
									type="button"
									onClick={() => {
										say("");
										set({ ...d, cover: "", color: defaults(d.title).color });
									}}
								>
									Use default cover
								</button>
							)}
							<button
								type="button"
								disabled={!d.title.trim()}
								onClick={() => void cover()}
							>
								Find on Open Library
							</button>
							<p>Shares only the ISBN, title and author when you search.</p>

							{message && <p role="status">{message}</p>}
						</div>
						<label className="setup-title">
							<span className="setup-label">Title</span>
							<input
								placeholder="Book title"
								required
								pattern=".*\S.*"
								maxLength={160}
								value={d.title}
								onChange={(e) => set({ ...d, title: e.target.value })}
							/>
						</label>
						<label className="setup-author">
							<span className="setup-label">Author</span>
							<input
								maxLength={160}
								placeholder="Add author"
								value={d.author}
								onChange={(e) => set({ ...d, author: e.target.value })}
							/>
						</label>
						<div className="pair">
							<label>
								<span className="setup-label">Genre</span>
								<select
									value={d.genre}
									onChange={(e) =>
										set({ ...d, genre: e.target.value as Details["genre"] })
									}
								>
									{genres.map((g) => (
										<option key={g} value={g}>
											{g[0]!.toUpperCase() + g.slice(1)}
										</option>
									))}
								</select>
								<ChevronDown aria-hidden="true" size={14} />
							</label>
							<label>
								<span className="setup-label">Language</span>
								<select
									value={d.language}
									onChange={(e) =>
										set({
											...d,
											language: e.target.value as Details["language"],
										})
									}
								>
									{narrationLocales.map((code) => (
										<option value={code} key={code}>
											{narrationLanguages[code]}
										</option>
									))}
									<option value="other">Other</option>
								</select>
								<ChevronDown aria-hidden="true" size={14} />
							</label>
						</div>

						<p className="setup-size">
							{item.format.toUpperCase()} · {pages}
						</p>
						<button
							type="submit"
							className="primary"
							disabled={item.stage === "processing"}
						>
							{item.stage === "review" ? "Review scanned pages" : "Continue"}
							<ArrowRight aria-hidden="true" size={18} />
						</button>
					</fieldset>
					<button
						className="setup-back"
						type="button"
						disabled={busy}
						onClick={close}
					>
						Back to imports
					</button>
				</form>
			)}
			{error && <p role="alert">{error}</p>}
		</section>
	);
}
