import { useState, useEffect, useRef } from "react";
import { ArrowUpRight, ChevronDown, NotebookPen } from "lucide-react";
import { openLink } from "../navigation";
import { deleteNote, saveNote, preserveQuotes, type Note } from "./store";
import { request } from "../library/private";
import "./notes.css";

function Row({
	note,
	owner,
	href,
}: {
	note: Note;
	owner: string;
	href: string | undefined;
}) {
	const [mode, setMode] = useState<"edit" | "delete">();
	const [draft, change] = useState(note.body);
	const [failed, fail] = useState(false);
	const [busy, setBusy] = useState(false);
	async function commit() {
		setBusy(true);
		fail(false);
		try {
			if (mode === "delete") await deleteNote(owner, note.id);
			else await saveNote(owner, note, draft, note);
			setMode(undefined);
		} catch {
			fail(true);
		} finally {
			setBusy(false);
		}
	}
	return (
		<li>
			<div>
				<small>
					Paragraph {note.block + 1} · {note.quoteLanguage && "Translation · "}
					{new Date(note.updated).toLocaleDateString(undefined, {
						month: "short",
						day: "numeric",
					})}
				</small>
				{href ? (
					<a href={href} onClick={openLink}>
						Open passage <ArrowUpRight />
					</a>
				) : (
					<small>Edition changed</small>
				)}
			</div>
			{note.quote ? (
				<blockquote dir="auto" lang={note.quoteLanguage}>
					{note.quote}
				</blockquote>
			) : (
				<small>Original excerpt unavailable</small>
			)}
			{mode === "edit" ? (
				<textarea
					aria-label="Edit note"
					rows={3}
					maxLength={2000}
					value={draft}
					onChange={(e) => change(e.currentTarget.value)}
				/>
			) : (
				<p dir="auto">{note.body}</p>
			)}
			{mode === "delete" && <strong>Delete this note?</strong>}
			{failed && (
				<p role="alert">
					Couldn’t update this note. Check your storage and try again.
				</p>
			)}
			<div>
				{mode ? (
					<>
						<button
							type="button"
							disabled={busy}
							onClick={() => {
								setMode(undefined);
								fail(false);
							}}
						>
							Cancel
						</button>
						<button
							type="button"
							disabled={busy || (mode === "edit" && !draft.trim())}
							onClick={commit}
						>
							{mode === "edit" ? "Save changes" : "Confirm deletion"}
						</button>
					</>
				) : (
					<>
						<button
							type="button"
							onClick={() => {
								change(note.body);
								setMode("edit");
							}}
						>
							Edit note
						</button>
						<button type="button" onClick={() => setMode("delete")}>
							Delete note
						</button>
					</>
				)}
			</div>
		</li>
	);
}

// Older notes have offsets only. Resolve them from the same edition on first
// expansion and persist the exact excerpt without replacing any edits.
async function restore(
	owner: string,
	edition: string,
	idea: string | undefined,
	notes: Note[],
	signal: AbortSignal,
) {
	const missing = notes.filter((n) => !n.quote && n.edition === edition);
	if (!missing.length) return;
	const quotes = new Map<string, string>();
	const blocks = new Map<number, string>();
	if (idea) {
		const { volumeWindow } = await import("../reader/useBook");
		for (const note of missing) {
			if (blocks.has(note.block)) continue;
			const page = await volumeWindow(
				{ editionId: edition, id: idea },
				note.block,
				signal,
			);
			for (const block of page?.blocks ?? [])
				blocks.set(block.ordinal, block.text);
		}
	} else if (owner.startsWith("account:")) {
		const result = await request(owner.slice(8), edition, { signal });
		const data = await result.json();
		data.blocks.forEach((b: { text: string }, i: number) =>
			blocks.set(i, b.text),
		);
	}
	for (const note of missing) {
		const source = blocks.get(note.block);
		if (
			source &&
			note.start >= 0 &&
			note.end <= source.length &&
			note.end > note.start
		)
			quotes.set(note.id, source.slice(note.start, note.end));
	}
	if (!signal.aborted && quotes.size) await preserveQuotes(owner, quotes);
}

export function NoteList({
	title,
	reveal,
	owner,
	notes,
	edition,
	idea,
}: {
	owner: string;
	title: string;
	reveal: { book: string } | undefined;
	notes: Note[];
	edition: string;
	idea: string | undefined;
}) {
	const [open, setOpen] = useState(!!reveal);
	const ref = useRef<HTMLDetailsElement>(null);
	useEffect(() => {
		if (!reveal) return;
		setOpen(true);
		const frame = requestAnimationFrame(() => {
			ref.current?.querySelector("summary")?.focus({ preventScroll: true });
			ref.current?.scrollIntoView({ block: "start" });
		});
		return () => cancelAnimationFrame(frame);
	}, [reveal]);
	useEffect(() => {
		if (!open || !notes.some((n) => !n.quote)) return;
		const controller = new AbortController();
		void restore(owner, edition, idea, notes, controller.signal).catch(
			() => {},
		);
		return () => controller.abort();
	}, [owner, edition, idea, notes, open]);
	if (!notes.length) return null;
	return (
		<details
			className="book-notes"
			ref={ref}
			open={open}
			onToggle={(e) => setOpen(e.currentTarget.open)}
		>
			<summary>
				<NotebookPen />
				{notes.length} {notes.length === 1 ? "note" : "notes"}{" "}
				<span>On this device</span>
				<ChevronDown />
			</summary>
			<h3>{title}</h3>
			<ul>
				{notes.map((n) => (
					<Row
						key={n.id}
						note={n}
						owner={owner}
						href={
							n.edition !== edition
								? undefined
								: idea
									? "#/volume/" + idea + "/" + n.block + "?note=" + n.id
									: "#/imports/" + n.book + "/note-" + n.id
						}
					/>
				))}
			</ul>
		</details>
	);
}
