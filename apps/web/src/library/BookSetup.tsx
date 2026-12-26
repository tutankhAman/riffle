import { narrationLanguages, narrationLocales } from "@riffle/core/languages";
import { privateProgress } from "../reader/bookmark";
import { useState } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { cardCount, genres, type Details } from "@riffle/core/imports";
import { defaults, request, status, type Item } from "./private";
import { PrivateCover } from "./PrivateCover";
import { findCover, imageCover } from "./artwork";

export function BookSetup({
	item,
	initial,
	owner,
	canAnalyze,
	close,
}: {
	item: Item;
	initial: Details;
	owner: string;
	canAnalyze: boolean;
	close: () => void;
}) {
	const [d, set] = useState(initial);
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
			if (item.stage === "review")
				location.hash = "#/imports/" + item.id + "/review";
			else if (!cards && !item.cardInfo) location.hash = "#/imports/" + item.id;
			else location.hash = "#/library/" + item.id;
		} catch {
			fail("Couldn’t save this book. Check your connection and try again.");
		} finally {
			wait(false);
		}
	}
	return (
		<section className="setup-book">
			<small>Step {choose ? 3 : 2} of 3</small>
			<h1>{choose ? "How would you like to read?" : "Confirm the details"}</h1>
			{choose ? (
				<>
					<div className="book-proof">
						<PrivateCover details={d} />
						<div>
							<h2>{d.title}</h2>
							{d.author}
							<p>
								{item.format.toUpperCase()} · About {item.pages}{" "}
								{item.pages === 1 ? "page" : "pages"}
							</p>
						</div>
					</div>
					<button
						className="read-choice"
						type="button"
						disabled={busy}
						onClick={() => void save(false)}
					>
						<strong>{item.cardInfo ? "Save details" : "Just read"}</strong>
						<ArrowRight />
						<span>
							{item.cardInfo
								? "Keep your existing cards."
								: "Open the book without creating cards."}
						</span>
					</button>
					{(!done || (progress && item.cardInfo!.target < count + 10)) && (
						<>
							<button
								className="read-choice"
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
								<ArrowRight />
								<span>
									{item.cardInfo
										? status(item)
										: count +
											" private cards with English and Hindi hooks, passages and recall questions."}
								</span>
							</button>
							<p>
								{canAnalyze
									? "Choosing this option sends the title, genre and selected passages to Sarvam 105B. You can read while your cards are created."
									: "Card creation is offline. You can still read this book."}
							</p>
						</>
					)}
					<button type="button" disabled={busy} onClick={() => next(false)}>
						Back to details
					</button>
				</>
			) : (
				<form
					onSubmit={(e) => {
						e.preventDefault();
						if (ready) {
							next(true);
							say("");
						} else if (item.stage === "review") void save(false);
					}}
				>
					<fieldset disabled={busy}>
						<div className="book-proof">
							<PrivateCover details={d} />
							<div>
								<label className="swap">
									Change cover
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
										onClick={() =>
											set({ ...d, cover: "", color: defaults(d.title).color })
										}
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
							</div>
						</div>
						{message && <p role="status">{message}</p>}
						<label>
							Title
							<input
								required
								pattern=".*\S.*"
								maxLength={160}
								value={d.title}
								onChange={(e) => set({ ...d, title: e.target.value })}
							/>
						</label>
						<label>
							Author
							<input
								maxLength={160}
								placeholder="Optional"
								value={d.author}
								onChange={(e) => set({ ...d, author: e.target.value })}
							/>
						</label>
						<div className="pair">
							<label>
								Genre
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
							</label>
							<label>
								Language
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
							</label>
						</div>
						<button
							type="submit"
							className="primary"
							disabled={item.stage === "processing"}
						>
							{item.stage === "processing" ? (
								<>
									<LoaderCircle />
									Extracting text…
								</>
							) : item.stage === "review" ? (
								"Review scanned pages"
							) : (
								"Continue"
							)}
							<ArrowRight />
						</button>
					</fieldset>
				</form>
			)}
			{error && <p role="alert">{error}</p>}
			{!choose && (
				<button type="button" disabled={busy} onClick={close}>
					Back to imports
				</button>
			)}
		</section>
	);
}
