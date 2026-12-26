import { useEffect, useState, useLayoutEffect } from "react";
import { LockKeyhole, FileUp } from "lucide-react";
import { account } from "../account/port";

import Volume from "../reader/Volume";
import { storePrivate, type PrivateBook } from "../reader/bookmark";
import { createPortal } from "react-dom";
import { openLink } from "../navigation";
import "./imports.css";

import {
	type Item,
	defaults,
	request,
	usePrivateShelf,
	mark,
	status,
} from "./private";
import type { Details, CardSet } from "@riffle/core/imports";
import { inspect } from "./artwork";
import { SavedIdea } from "../feed/PrivateCard";
import { BookSetup } from "./BookSetup";
type Book = Item & {
	cards: CardSet | null;
	canGenerate: boolean;
	blocks: {
		text: string;
		page: number | null;
		chapter: string;
		ocr?: boolean;
	}[];
};
export default function Imports({
	id,
	action,
}: {
	id: string | undefined;
	action: string | undefined;
}) {
	if (!account?.owner)
		return (
			<>
				<h1>Add your own book</h1>
				<p className="privacy-note">
					<LockKeyhole aria-hidden="true" /> Sign in to import books. Only you
					can open them.
				</p>
				<a className="primary" href="#/login" onClick={openLink}>
					Log in or sign up
				</a>
			</>
		);
	if (id && action?.startsWith("idea-"))
		return (
			<SavedIdea
				owner={account.owner}
				id={id}
				index={Number(action.slice(5))}
			/>
		);
	return (
		<div className="imports">
			<small>
				<LockKeyhole size={16} /> Only you
			</small>
			{id && action !== "edit" ? (
				<Edition key={id} owner={account.owner} id={id} action={action} />
			) : (
				<Collection owner={account.owner} edit={id} />
			)}
		</div>
	);
}

function Collection({
	owner,
	edit,
}: {
	owner: string;
	edit: string | undefined;
}) {
	const [pdf, setPdf] = useState(false);
	const { shelf, reload, failed } = usePrivateShelf();
	const [draft, draftBook] = useState<{ id: string; initial: Details }>();
	const [editing, editBook] = useState(edit);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [remove, setRemove] = useState("");
	async function act(path: string, init: RequestInit, form?: HTMLFormElement) {
		setError("");
		setBusy(true);
		try {
			const fileData =
				init.body instanceof File ? inspect(init.body) : undefined;
			const size = 3 * 1024 * 1024;
			if (shelf?.cloud && init.body instanceof File && init.body.size > size) {
				const file = init.body,
					id = crypto.randomUUID();
				for (let offset = 0; offset < file.size; offset += size)
					await request(owner, "chunk?id=" + id + "&n=" + offset / size, {
						method: "POST",
						body: file.slice(offset, offset + size),
					});
				init = {
					method: "POST",
					headers: {
						...init.headers,
						"x-upload-id": id,
						"x-upload-size": String(file.size),
					},
				};
			}
			const response = await request(owner, path, init);
			if (fileData) {
				const item: Item = await response.json();
				const meta = await fileData;
				draftBook({
					id: item.id,
					initial: {
						...defaults(item.title),
						...meta,
						title: meta.title || item.title,
					},
				});
				editBook(item.id);
			}
			if (init.method === "DELETE") {
				storePrivate(owner, path);
				mark(owner, path);
			}
			form?.reset();
			if (form) setPdf(false);
			setRemove("");
			reload();
		} catch (e) {
			setError(
				e instanceof Error && e.message === "409"
					? "Already imported or the 20-book shelf is full."
					: "Couldn’t finish. Check the file and your connection.",
			);
		} finally {
			setBusy(false);
		}
	}
	const item = shelf?.items.find((i) => i.id === editing);
	if (item && item.stage !== "failed" && item.cardInfo?.status !== "working")
		return (
			<BookSetup
				key={item.id}
				item={item}
				initial={
					item.details ??
					(draft?.id === item.id ? draft.initial : defaults(item.title))
				}
				owner={owner}
				canAnalyze={!!shelf?.canAnalyze}
				close={() => {
					editBook(undefined);
					if (edit) location.hash = "#/imports";
				}}
			/>
		);
	return (
		<>
			<small>Step 1 of 3</small>
			<h1>Add your own book</h1>
			{shelf?.enabled ? (
				<form
					className="upload-book"
					onSubmit={(e) => {
						e.preventDefault();
						const data = new FormData(e.currentTarget);
						const file = data.get("file");
						if (
							!(file instanceof File) ||
							!file.size ||
							file.size > 16777216 ||
							!/[.](txt|epub|pdf)$/i.test(file.name)
						) {
							setError("Choose a nonempty TXT, EPUB or PDF up to 16 MB.");
							return;
						}
						const title = file.name.replace(/\.[^.]+$/, "").trim() || "My book";
						void act(
							"shelf",
							{
								method: "POST",
								headers: {
									"x-format": file.name.split(".").pop()!.toLowerCase(),
									"x-title": encodeURIComponent(
										Array.from(title).slice(0, 80).join(""),
									),
									"x-rights": "confirmed",
									...(data.has("consent")
										? {
												"x-document-consent": "sarvam",
												"x-language": String(data.get("language")),
											}
										: {}),
								},
								body: file,
							},
							e.currentTarget,
						);
					}}
				>
					<label>
						Choose a book
						<input
							onChange={(e) =>
								setPdf(/\.pdf$/i.test(e.target.files?.[0]?.name ?? ""))
							}
							type="file"
							name="file"
							required
							accept=".epub,.pdf,.txt"
						/>
					</label>
					<div className="fine">
						EPUB, PDF or TXT · Up to 16 MB. Your book and its cards are private.
						Review recognized pages before reading.
					</div>
					<label>
						<input type="checkbox" required /> I have permission to import this
						book.
					</label>
					{pdf && shelf.cloud && (
						<>
							<label>
								PDF language{" "}
								<select name="language">
									<option value="en-IN">English</option>
									<option value="hi-IN">Hindi</option>
								</select>
							</label>
							<label>
								<input type="checkbox" required name="consent" /> I agree to
								send this PDF to Sarvam Document AI for text extraction and OCR.
							</label>
						</>
					)}
					<button type="submit" className="primary" disabled={busy}>
						<FileUp />
						{busy ? "Working…" : "Import book"}
					</button>
				</form>
			) : (
				<p role="status">
					{shelf
						? "Imports are offline on this server. Existing books are still available."
						: "Loading your shelf…"}
				</p>
			)}
			{(error || failed) && (
				<div role="alert">
					{error || "Couldn’t refresh your books."}{" "}
					<button
						type="button"
						onClick={() => {
							setError("");
							reload();
						}}
					>
						Refresh shelf
					</button>
				</div>
			)}
			{shelf?.items.length === 0 && <p>Your first import will appear here.</p>}
			{shelf?.items.map((item) => (
				<article className="shelf" key={item.id}>
					<small>{item.format.toUpperCase()}</small>
					<h2>{item.title}</h2>
					{item.cardInfo && <p>{status(item)}</p>}
					{item.stage === "ready" && item.cardInfo?.status !== "working" && (
						<button type="button" onClick={() => editBook(item.id)}>
							Edit details &amp; cards
						</button>
					)}
					{item.stage === "processing" && (
						<div role="status">
							<progress aria-label="Extracting text" /> Extracting text…
						</div>
					)}
					{item.stage === "failed" && (
						<div role="status">
							Import interrupted or unreadable. Retry or choose an unlocked
							copy.
						</div>
					)}
					<div className="actions">
						{item.stage === "failed" && (
							<button
								type="button"
								className="pill"
								disabled={busy}
								onClick={() => void act(item.id + "/retry", { method: "POST" })}
							>
								Retry import
							</button>
						)}
						{(item.stage === "ready" || item.stage === "review") && (
							<a
								href={"#/imports/" + item.id}
								onClick={openLink}
								className="primary"
							>
								{item.stage === "review" ? "Review scanned pages" : "Read book"}
							</a>
						)}
						{remove === item.id ? (
							<>
								<span>Remove this book, its cards and all recordings?</span>
								<button
									disabled={busy}
									className="pill"
									type="button"
									onClick={() => void act(item.id, { method: "DELETE" })}
								>
									Confirm deletion
								</button>
								<button type="button" onClick={() => setRemove("")}>
									Cancel
								</button>
							</>
						) : (
							<button type="button" onClick={() => setRemove(item.id)}>
								Delete
							</button>
						)}
					</div>
				</article>
			))}
		</>
	);
}
function Edition({
	owner,
	id,
	action,
}: {
	owner: string;
	id: string;
	action: string | undefined;
}) {
	const [book, setBook] = useState<Book>();
	const [failed, setFailed] = useState(false);
	const [error, setError] = useState(false);
	useEffect(() => {
		let active = true;
		request(owner, id)
			.then((r) => r.json())
			.then((b) => {
				if (active) setBook(b);
			})
			.catch(() => {
				if (active) setFailed(true);
			});
		return () => {
			active = false;
		};
	}, [owner, id]);
	if (failed)
		return (
			<p role="alert">
				This book is unavailable.{" "}
				<a href="#/imports" onClick={openLink}>
					Add your own book
				</a>
			</p>
		);
	if (!book) return <p role="status">Opening book…</p>;
	if (book.stage === "review")
		return (
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					const edits = new FormData(e.currentTarget).getAll("page");
					try {
						await request(owner, id + "/approve", {
							method: "POST",
							body: JSON.stringify(edits),
						});
						if (action === "review")
							location.replace("#/imports/" + id + "/edit");
						else setBook(await (await request(owner, id)).json());
					} catch {
						setError(true);
					}
				}}
			>
				<h1>Review scanned pages</h1>
				<p>
					Compare the recognized text with your original copy of {book.title}.
					Correct any mistakes before you continue.
				</p>
				{book.blocks
					.filter((b) => b.ocr)
					.map((b) => (
						<label key={b.page}>
							Page {b.page}
							<textarea required name="page" rows={10} defaultValue={b.text} />
						</label>
					))}
				{error && (
					<span role="alert">Couldn’t save corrections. Try again.</span>
				)}
				<button className="primary" type="submit">
					Approve reviewed text
				</button>
			</form>
		);
	return <PrivateVolume id={id} book={book} owner={owner} action={action} />;
}
function PrivateVolume({
	action,
	owner,
	id,
	book,
}: {
	owner: string;
	id: string;
	book: Book;
	action: string | undefined;
}) {
	const [source] = useState<PrivateBook>(() => ({
		id,
		bookId: id,
		editionId: id,
		title: book.title,
		language: book.details?.language,
		blocks: book.blocks,
		canGenerate: book.canGenerate,
		owner,
	}));
	useLayoutEffect(() => {
		const app = document.querySelector<HTMLElement>('[data-page="imports"]');
		if (!app) return;
		app.inert = true;
		return () => {
			app.inert = false;
		};
	}, []);
	const idea = action?.startsWith("source-")
		? book.cards?.ideas[Number(action.slice(7))]
		: undefined;
	const block = idea?.block ?? 0;
	const offset = idea
		? (book.blocks[block]?.text.indexOf(idea.quote) ?? -1)
		: 0;
	const at = !!idea && offset >= 0;
	return createPortal(
		<div className="private-volume">
			<Volume
				story={source}
				initial={at ? block : 0}
				offset={at ? offset : 0}
				quoteLength={at ? idea.quote.length : 0}
				intent={at ? "card" : action === "listen" ? "listen" : "resume"}
			/>
		</div>,
		document.body,
	);
}
