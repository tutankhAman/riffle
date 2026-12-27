import { useState } from "react";
import { ArrowUpRight, ChevronDown, NotebookPen } from "lucide-react";
import { openLink } from "../navigation";
import { deleteNote, saveNote, type Note } from "./store";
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
					Paragraph {note.block + 1} ·{" "}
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

export function NoteList({
	owner,
	notes,
	edition,
	idea,
}: {
	owner: string;
	notes: Note[];
	edition: string;
	idea: string | undefined;
}) {
	if (!notes.length) return null;
	return (
		<details className="book-notes">
			<summary>
				<NotebookPen />
				{notes.length} {notes.length === 1 ? "note" : "notes"}{" "}
				<span>On this device</span>
				<ChevronDown />
			</summary>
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
