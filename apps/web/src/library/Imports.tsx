import { PdfProvider } from "../reader/PdfFigure";
import { Recovery } from "../errors/Recovery";
import { removeImportNotes } from "../notes/store";
import { useEffect, useState, useLayoutEffect } from "react";
import { LockKeyhole } from "lucide-react";
import { update } from "./session";
import { account } from "../account/port";

import Volume from "../reader/Volume";
import { storePrivate, type PrivateBook } from "../reader/bookmark";
import { createPortal } from "react-dom";
import { exploreImport, openLink, goTo } from "../navigation";
import "./imports.css";
import { ImportFlow, ChooseBook } from "./ImportFlow";

import {
	type Item,
	defaults,
	request,
	usePrivateShelf,
	mark,
	marks,
	status,
} from "./private";
import type { Details, CardSet } from "@riffle/core/imports";
import { inspect } from "./artwork";
import { CardProgress } from "./CardProgress";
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
			<ImportFlow>
				<h1>Add your own book</h1>
				<p className="privacy-note">
					<LockKeyhole aria-hidden="true" /> Sign in to import books. Only you
					can open them.
				</p>
				<a className="primary" href="/login" onClick={openLink}>
					Log in or sign up
				</a>
			</ImportFlow>
		);
	if (id && action === "cards")
		return (
			<ImportFlow bookId={id}>
				<CardJob id={id} owner={account.owner} />
			</ImportFlow>
		);
	if (id && action !== "edit") {
		return (
			<div className="imports">
				<Edition key={id} owner={account.owner} id={id} action={action} />
			</div>
		);
	}
	return (
		<ImportFlow>
			<Collection owner={account.owner} edit={id} />
		</ImportFlow>
	);
}

function CardJob({ owner, id }: { owner: string; id: string }) {
	const { shelf, reload, failed, refreshing } = usePrivateShelf();
	const item = shelf?.items.find((i) => i.id === id);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(false);
	async function retry(details: Details) {
		setBusy(true);
		setError(false);
		try {
			await request(owner, id + "/details", {
				method: "POST",
				headers: { "x-card-consent": "sarvam" },
				body: JSON.stringify(details),
			});
			reload();
		} catch {
			setError(true);
		} finally {
			setBusy(false);
		}
	}
	if (!shelf && !failed) return <p role="status">Checking your cards…</p>;
	if (!item?.cardInfo || failed)
		return (
			<Recovery
				title="Couldn’t check card progress"
				message="Try again to see if your cards are ready."
				retry={{ label: "Check again", run: reload }}
				destination={{ href: "/library", label: "My library" }}
			/>
		);
	const details = item.details;
	return (
		<>
			<CardProgress
				item={item}
				retry={() => {
					if (details) void retry(details);
				}}
				busy={busy || refreshing}
				canAnalyze={!!details && !!shelf?.canAnalyze}
				explore={() => exploreImport(id)}
			/>
			{error && (
				<p role="alert">
					Couldn’t restart card creation. Check your connection and try again.
				</p>
			)}
		</>
	);
}

function Collection({
	owner,
	edit,
}: {
	owner: string;
	edit: string | undefined;
}) {
	const [progress, setProgress] = useState("");
	const [manage, setManage] = useState(false);
	const { shelf, reload, failed } = usePrivateShelf();

	const [editing, editBook] = useState(edit);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [remove, setRemove] = useState("");
	const [upload, setUpload] = useState<{
		controller: AbortController;
		part: number;
		total: number;
	}>();
	const [cancelled, setCancelled] = useState(false);
	async function act(path: string, init: RequestInit, form?: HTMLFormElement) {
		setError("");
		setBusy(true);
		setCancelled(false);
		let chunks: AbortController | undefined;
		try {
			let pdfIndex = "";
			if (
				shelf?.cloud &&
				init.body instanceof File &&
				/\.pdf$/i.test(init.body.name)
			) {
				setProgress("Checking PDF on your device…");
				const { indexPdf } = await import("./pdf");
				const index = await indexPdf(
					init.body,
					new AbortController().signal,
					(n, total) => setProgress("Reading page " + n + " of " + total + "…"),
				);
				pdfIndex = index.json;
				if (index.language === "hi-IN")
					init.headers = { ...init.headers, "x-language": index.language };
			}
			if (init.body instanceof File) setProgress("Adding to your library…");
			const fileData =
				init.body instanceof File ? inspect(init.body) : undefined;
			const size = 3 * 1024 * 1024;
			if (
				shelf?.cloud &&
				init.body instanceof File &&
				init.body.size + (pdfIndex ? new Blob([pdfIndex]).size : 0) > size
			) {
				const file = init.body,
					id = crypto.randomUUID();
				chunks = new AbortController();
				const total = Math.ceil(file.size / size);
				for (let offset = 0; offset < file.size; offset += size) {
					setUpload({ controller: chunks, part: offset / size + 1, total });
					await request(owner, "chunk?id=" + id + "&n=" + offset / size, {
						method: "POST",
						body: file.slice(offset, offset + size),
						signal: chunks.signal,
					});
					chunks.signal.throwIfAborted();
				}
				// Once the server starts creating a book, cancellation cannot undo it.
				setUpload(undefined);
				chunks = undefined;
				init = {
					method: "POST",
					headers: {
						...init.headers,
						"x-upload-id": id,
						"x-upload-size": String(file.size),
					},
				};
			}
			if (fileData) {
				const meta = await fileData;
				const headers = new Headers(init.headers);
				const fallback = decodeURIComponent(headers.get("x-title")!);
				const payload = new FormData();
				if (pdfIndex) payload.set("pdfIndex", pdfIndex);
				if (init.body instanceof File) payload.set("file", init.body);
				payload.set(
					"details",
					JSON.stringify({
						...defaults(fallback),
						...meta,
						title: meta.title || fallback,
						...(headers.get("x-language") === "hi-IN"
							? { language: "hi" }
							: {}),
					}),
				);
				const response = await request(owner, path, { ...init, body: payload });
				const item: Item = await response.json();
				goTo("/library/" + item.id, true);
				return;
			}
			await request(owner, path, init);
			if (init.method === "DELETE") {
				if (path === editing) editBook(undefined);
				storePrivate(owner, path);
				mark(owner, path);
				if (account?.owner === owner) {
					const retained = (id: string) =>
						!id.startsWith("private-" + path + "-");
					update((data) => ({
						...data,
						saved: data.saved.filter(retained),
						...(data.ideaLikes && {
							ideaLikes: data.ideaLikes.filter(retained),
						}),
					}));
				}
				await removeImportNotes(owner, path);
			}
			form?.reset();
			if (init.method === "DELETE" && shelf?.items.length === 1)
				setManage(false);
			setRemove("");
			reload();
		} catch (e) {
			if (chunks?.signal.aborted) setCancelled(true);
			else if (chunks)
				setError(
					"Upload interrupted. Check your connection and try importing again.",
				);
			else
				setError(
					e instanceof Error && e.message === "402"
						? "The ₹10 testing budget can’t cover this request."
						: e instanceof Error && e.message === "409"
							? "This book is already in your library."
							: "Couldn’t finish. Check the file and your connection.",
				);
		} finally {
			setProgress("");
			setUpload(undefined);
			setBusy(false);
		}
	}
	const item = shelf?.items.find((i) => i.id === editing);
	if (editing && !item && !failed && !shelf)
		return <h1 role="status">Opening your book…</h1>;
	if (item?.stage === "processing" && !failed)
		return (
			<>
				<h1 role="status">Extracting text…</h1>
				<p>{item.title}</p>
				<progress aria-label="Extracting text" />
			</>
		);
	if (
		item &&
		item.stage !== "failed" &&
		item.stage !== "processing" &&
		item.cardInfo?.status !== "working"
	)
		return (
			<BookSetup
				key={item.id}
				item={item}
				initial={item.details ?? defaults(item.title)}
				owner={owner}
				canAnalyze={!!shelf?.canAnalyze}
				onCards={() => {
					goTo("/imports/" + item.id + "/cards");
				}}
				close={() => {
					editBook(undefined);
					if (edit) goTo("/imports");
				}}
			/>
		);
	return (
		<>
			{manage || item?.stage === "failed" ? (
				<h1>Your private books</h1>
			) : shelf?.enabled ? (
				<form
					className="upload-book"
					onChange={() => {
						setCancelled(false);
						setError("");
					}}
					onSubmit={(e) => {
						e.preventDefault();
						const data = new FormData(
							e.currentTarget,
							(e.nativeEvent as SubmitEvent).submitter,
						);
						const file = data.get("file");
						if (
							e.currentTarget.querySelector<HTMLInputElement>(
								"input[type=file]",
							)?.files?.length !== 1 ||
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
									...(data.has("cards") ? { "x-card-consent": "sarvam" } : {}),
								},
								body: file,
							},
							e.currentTarget,
						);
					}}
				>
					<ChooseBook
						canAnalyze={shelf.canAnalyze}
						busy={busy}
						cloud={shelf.cloud}
					/>
					{busy && !upload && progress && <p role="status">{progress}</p>}
					{upload && (
						<div className="upload-progress">
							<p role="status">
								Uploading part {upload.part} of {upload.total}…
							</p>
							<button
								className="manage"
								type="button"
								onClick={() => upload.controller.abort()}
							>
								Cancel upload
							</button>
						</div>
					)}
					{cancelled && <p role="status">Upload cancelled.</p>}
				</form>
			) : failed ? null : (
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
			{shelf?.items.length === 0 && (
				<p className="privacy-note">
					<LockKeyhole size={14} />
					Only you can see your books and cards.
				</p>
			)}
			{!!shelf?.items.length && (
				<button
					className="manage"
					type="button"
					onClick={() => {
						setManage(!manage && item?.stage !== "failed");
						editBook(undefined);
						setRemove("");
						setError("");
					}}
				>
					{manage || item?.stage === "failed"
						? "Add another book"
						: "Manage books (" + shelf.items.length + ")"}
				</button>
			)}
			{(manage || item?.stage === "failed" || !shelf?.enabled) &&
				shelf?.items.map((item) => (
					<article className="shelf" key={item.id}>
						<small>{item.format.toUpperCase()}</small>
						<h2>{item.title}</h2>
						{item.cardInfo && (
							<a href={"/imports/" + item.id + "/cards"} onClick={openLink}>
								{status(item)} · View progress
							</a>
						)}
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
									onClick={() =>
										void act(item.id + "/retry", { method: "POST" })
									}
								>
									Retry import
								</button>
							)}
							{item.stage === "ready" && (
								<a
									href={"/imports/" + item.id}
									onClick={openLink}
									className="primary"
								>
									Read book
								</a>
							)}
							{remove === item.id ? (
								<>
									<span>
										Remove this book, its cards, recordings and local notes?
									</span>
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
	const [attempt, retry] = useState(0);
	const [failed, setFailed] = useState(false);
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
	}, [owner, id, attempt]);
	if (failed)
		return (
			<Recovery
				art="book"
				title="This book is unavailable"
				message="Check your connection or open another book from your library."
				retry={{
					label: "Try again",
					run: () => {
						setFailed(false);
						retry((n) => n + 1);
					},
				}}
				destination={{ href: "/library", label: "My library" }}
			/>
		);
	if (!book) return <p role="status">Opening book…</p>;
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
		pdf: book.format === "pdf",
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
	// Older saved links use idea-N. Both routes open the same source in the reader.
	const index = action?.match(/^(?:source|idea)-(\d+)$/)?.[1];
	const idea =
		index === undefined ? undefined : book.cards?.ideas[Number(index)];
	useEffect(() => {
		if (!idea) return;
		const seen = marks(owner, id).seen;
		if (!seen.includes(Number(index)))
			mark(owner, id, { seen: [...seen, Number(index)] });
	}, [owner, id, idea, index]);
	const block = idea?.block ?? 0;
	const offset = idea
		? (book.blocks[block]?.text.indexOf(idea.quote) ?? -1)
		: 0;
	const at = !!idea && offset >= 0;
	return createPortal(
		<div className="private-volume">
			<PdfProvider book={source}>
				<Volume
					story={source}
					noteId={action?.startsWith("note-") ? action.slice(5) : undefined}
					initial={at ? block : 0}
					offset={at ? offset : 0}
					quoteLength={at ? idea.quote.length : 0}
					intent={at ? "card" : action === "listen" ? "listen" : "resume"}
				/>
			</PdfProvider>
		</div>,
		document.body,
	);
}
