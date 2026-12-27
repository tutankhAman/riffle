import { get, update } from "idb-keyval";
import { useEffect, useState } from "react";
import { account } from "../account/port";
import { useSession } from "../library/session";
import { db } from "../library/storage";

// Notes never enter ReaderData, the account sync queue or the assessment body.
// Keep the original excerpt on device. Older records only have coordinates.
export type Anchor = {
	book: string;
	idea?: string;
	quoteLanguage?: string;
	quote?: string;
	edition: string;
	block: number;
	start: number;
	end: number;
};
export type Note = Anchor & {
	id: string;
	body: string;
	updated: number;
};
type Notebook = { notes: Note[]; removed: string[] };
export const notebookKey = (owner: string) => "notes:v1:" + owner;
const blank: Notebook = { notes: [], removed: [] };
const changes =
	typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
		? new BroadcastChannel("riffle-notes")
		: undefined;
export function useNoteOwner() {
	const { owner } = useSession();
	return account?.owner ? "account:" + account.owner : owner;
}
export function useNotes() {
	const owner = useNoteOwner();
	const [result, set] = useState<{
		owner: string;
		notes: Note[];
		failed: boolean;
	}>();
	useEffect(() => {
		let active = true;
		async function read() {
			try {
				const book = await get<Notebook>(notebookKey(owner), db);
				if (active) set({ owner, notes: book?.notes ?? [], failed: false });
			} catch {
				if (active) set({ owner, notes: [], failed: true });
			}
		}
		void read();
		window.addEventListener("riffle-notes", read);
		changes?.addEventListener("message", read);
		return () => {
			active = false;
			window.removeEventListener("riffle-notes", read);
			changes?.removeEventListener("message", read);
		};
	}, [owner]);
	return result?.owner === owner ? result : undefined;
}
async function modify(owner: string, change: (book: Notebook) => Notebook) {
	await update<Notebook>(
		notebookKey(owner),
		(book) => change(book ?? blank),
		db,
	);
	window.dispatchEvent(new Event("riffle-notes"));
	changes?.postMessage("changed");
}
export function saveNote(
	owner: string,
	anchor: Anchor,
	body: string,
	previous?: Note,
) {
	const text = body.trim();
	if (!text || text.length > 2000) throw Error("Invalid note");
	return modify(owner, (book) => {
		if (book.removed.includes(anchor.book)) throw Error("Book removed");
		if (
			previous &&
			!book.notes.some(
				(n) => n.id === previous.id && n.updated === previous.updated,
			)
		)
			throw Error("Note changed");
		const { book: id, edition, block, start, end } = anchor;
		const quote =
			anchor.quote ??
			(previous
				? book.notes.find((n) => n.id === previous.id)?.quote
				: undefined);
		const note = {
			...(quote ? { quote } : {}),
			...(anchor.quoteLanguage ? { quoteLanguage: anchor.quoteLanguage } : {}),
			book: id,
			...(anchor.idea ? { idea: anchor.idea } : {}),
			edition,
			block,
			start,
			end,
			id: previous?.id ?? crypto.randomUUID(),
			body: text,
			updated: Math.max(Date.now(), (previous?.updated ?? 0) + 1),
		};
		return {
			...book,
			notes: [note, ...book.notes.filter((n) => n.id !== note.id)],
		};
	});
}
export function deleteNote(owner: string, id: string) {
	return modify(owner, (book) => ({
		...book,
		notes: book.notes.filter((n) => n.id !== id),
	}));
}
export function removeImportNotes(owner: string, id: string) {
	return modify("account:" + owner, (book) => ({
		notes: book.notes.filter((n) => n.book !== id),
		removed: [...new Set([...book.removed, id])],
	}));
}

export function preserveQuotes(owner: string, quotes: Map<string, string>) {
	return modify(owner, (book) => ({
		...book,
		notes: book.notes.map((note) => {
			const quote = quotes.get(note.id);
			return !note.quote && quote ? { ...note, quote } : note;
		}),
	}));
}
