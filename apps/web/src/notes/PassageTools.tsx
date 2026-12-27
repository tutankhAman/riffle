import { LanguageMenu } from "../reader/ChapterMenu";
import { useReadingFeatures } from "../reader/useReadingFeatures";
import { Languages, Mic, NotebookPen, Square, X, Check } from "lucide-react";
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type RefObject,
} from "react";
import {
	languageTag,
	narrationLanguages,
	narrationLocales,
	type NarrationLocale,
} from "@riffle/core/languages";
import { account } from "../account/port";
import { useDictation } from "../recall/useDictation";
import { visibleParagraphs } from "../reader/pages";
import type { WindowData } from "../reader/useBook";
import type { ReadingBook } from "../reader/bookmark";
import { ComparisonAudio } from "./ComparisonAudio";
import { saveNote, useNoteOwner, type Anchor } from "./store";
import "./passage.css";

type Passage = {
	block: number;
	start: number;
	end: number;
	text: string;
	translated: boolean;
	displayQuote?: string;
	displayLanguage?: string;
};
type Action = "note" | "compare" | "pick";
function passage(
	element: HTMLElement,
	data: WindowData,
	range?: Range,
): Passage | undefined {
	const block = Number(element.dataset.volume);
	const source = data.blocks.find((b) => b.ordinal === block)?.text;
	if (!source) return;
	const translated = element.dataset.sourceLength !== undefined;
	let start = 0,
		end = source.length;
	// DOM offsets are relative to the containing text node, including when
	// narration splits the sentence into word spans. Count from the block.
	if (range && !translated) {
		const before = document.createRange();
		before.selectNodeContents(element);
		before.setEnd(range.startContainer, range.startOffset);
		const selected = range.toString();
		start =
			Number(element.dataset.trim ?? 0) +
			before.toString().length +
			selected.length -
			selected.trimStart().length;
		end = start + selected.trim().length;
		if (end <= start || source.slice(start, end) !== selected.trim()) return;
	}
	const displayQuote = translated
		? (range ? range.toString() : element.textContent)?.trim()
		: undefined;
	return {
		block,
		start,
		end,
		text: source.slice(start, end),
		translated,
		...(displayQuote ? { displayQuote, displayLanguage: element.lang } : {}),
	};
}

function Comparison({
	story,
	selection,
	source,
	preferred,
	pause,
}: {
	story: ReadingBook;
	selection: Passage;
	source: NarrationLocale;
	preferred: NarrationLocale | undefined;
	pause: () => void;
}) {
	const [target, setTarget] = useState(
		preferred && preferred !== source
			? preferred
			: source === "en"
				? "hi"
				: "en",
	);
	const [consent, allow] = useState(!("owner" in story));
	const [attempt, retry] = useState(0);
	const [result, set] = useState<
		{ text: string; reviewed: boolean; recording?: string } | { error: string }
	>();
	const { block, start, end } = selection;
	const long = end - start > 2000;
	useEffect(() => {
		if (!consent || long) return;
		const controller = new AbortController();
		set(undefined);
		async function compare() {
			try {
				const response = await fetch("/v1/reading/compare", {
					method: "POST",
					redirect: "error",
					cache: "no-store",
					signal: AbortSignal.any([
						controller.signal,
						AbortSignal.timeout(20000),
					]),
					headers: {
						"content-type": "application/json",
						...("owner" in story
							? { "x-reader": story.owner, "x-translation-consent": "sarvam" }
							: {}),
					},
					body: JSON.stringify({
						edition: story.editionId,
						idea: story.id,
						block,
						start,
						end,
						target,
					}),
				});
				if (!response.ok) {
					if (!controller.signal.aborted)
						set({
							error:
								response.status === 401
									? "Sign in to translate this selection."
									: response.status === 429
										? "Please wait a minute before translating again."
										: "Translation unavailable. You can still read the original.",
						});
					return;
				}
				const { text, reviewed, recording } = await response.json();
				if (typeof text !== "string" || !text.trim()) throw Error();
				if (!controller.signal.aborted)
					set({
						text,
						reviewed: !!reviewed,
						...(reviewed && typeof recording === "string" && !("owner" in story)
							? { recording }
							: {}),
					});
			} catch {
				if (!controller.signal.aborted)
					set({ error: "Couldn’t reach the translator." });
			}
		}
		void compare();
		return () => controller.abort();
	}, [story, consent, block, start, end, target, attempt, long]);
	if (long)
		return (
			<p role="status">
				Select a shorter passage of up to 2,000 characters in the original text.
			</p>
		);
	return (
		<>
			<div className="compare-target">
				Translate into
				<LanguageMenu
					label="Translate into"
					value={target}
					options={narrationLocales
						.filter((code) => code !== source)
						.map((code) => ({ value: code, name: narrationLanguages[code] }))}
					onChange={(value) => {
						set(undefined);
						setTarget(value as NarrationLocale);
					}}
				/>
			</div>
			{!consent ? (
				<>
					<p>
						I have translation rights and agree to send this passage to Sarvam
						for translation.
					</p>
					<button
						type="button"
						className="passage-save"
						onClick={() => allow(true)}
					>
						Agree and translate
					</button>
				</>
			) : (
				<div role="status">
					{!result ? (
						"Translating…"
					) : "error" in result ? (
						<>
							{result.error}{" "}
							<button type="button" onClick={() => retry((n) => n + 1)}>
								Retry
							</button>
						</>
					) : (
						<>
							<p className="compare-copy" lang={languageTag(target)}>
								{result.text}
							</p>
							<div className="passage-actions">
								<small>
									{result.reviewed
										? "Edited translation"
										: "AI translation · Sarvam Translate"}
								</small>
								{result.recording && (
									<ComparisonAudio
										key={result.recording}
										file={result.recording}
										locale={target}
										pause={pause}
									/>
								)}
							</div>
						</>
					)}
				</div>
			)}
		</>
	);
}

function NoteDraft({
	anchor,
	personal,
	onSave,
	pause,
}: {
	anchor: Anchor;
	personal: boolean;
	onSave: () => void;
	pause: () => void;
}) {
	const owner = useNoteOwner();
	const [draft, change] = useState("");
	const [busy, wait] = useState(false);
	const [error, fail] = useState(false);
	const enabled = useReadingFeatures(true)?.dictate === true;
	const reader = account?.owner;
	const voice = useDictation(
		enabled && !!reader,
		(text) => change((old) => [old.trimEnd(), text].filter(Boolean).join(" ")),
		reader
			? { owner: reader, book: personal ? undefined : anchor.book }
			: undefined,
	);
	const idle = voice.phase === "idle";
	const long = draft.length > 2000;
	return (
		<form
			onSubmit={async (e) => {
				e.preventDefault();
				if (busy || !idle || !draft.trim() || long) return;
				wait(true);
				try {
					await saveNote(owner, anchor, draft);
					onSave();
				} catch {
					fail(true);
					wait(false);
				}
			}}
		>
			<textarea
				aria-label="Your note"
				placeholder="What stood out to you?"
				dir="auto"
				rows={4}
				value={draft}
				maxLength={2000}
				readOnly={busy || !idle}
				onChange={(e) => change(e.currentTarget.value)}
			/>
			<small>On this device · Find your notes in Library.</small>
			{enabled && voice.available && (
				<small>
					{personal
						? "Dictate sends your recording to Sarvam. No book text is sent."
						: anchor.book === "pride-and-prejudice"
							? "Dictate sends your recording and public character names to Sarvam."
							: "Dictate sends your recording to Sarvam."}
				</small>
			)}
			{error && (
				<p role="alert">Couldn’t save your note. Check browser storage.</p>
			)}
			{long && <p role="alert">Shorten your note to 2,000 characters.</p>}
			<small role="status">
				{
					{
						idle: voice.notice,
						requesting: "Waiting for microphone access…",
						recording: "Recording… Stops after 28 seconds.",
						transcribing: "Transcribing with Sarvam…",
					}[voice.phase]
				}
			</small>
			<div className="passage-actions">
				{idle ? (
					<>
						{enabled && voice.available && (
							<button
								type="button"
								disabled={busy}
								onClick={() => {
									pause();
									void voice.start();
								}}
							>
								<Mic /> Dictate
							</button>
						)}
						<button
							className="passage-save"
							type="submit"
							disabled={busy || long || !draft.trim()}
						>
							<Check /> Save note
						</button>
					</>
				) : (
					<>
						<button type="button" onClick={voice.cancel}>
							Cancel
						</button>
						{voice.phase === "recording" && (
							<button
								className="passage-save"
								type="button"
								onClick={voice.stop}
							>
								<Square /> Stop
							</button>
						)}
					</>
				)}
			</div>
		</form>
	);
}

function overlaps(
	selection: Passage,
	range: { from: number; to: number } | undefined,
) {
	return range && selection.start < range.to && selection.end > range.from;
}

export function PassageTools({
	cardRange,
	article,
	data,
	story,
	preferred,
	pause,
	showBars,
}: {
	cardRange: (ordinal: number) => { from: number; to: number } | undefined;
	article: RefObject<HTMLElement | null>;
	data: WindowData;
	story: ReadingBook;
	preferred: NarrationLocale | undefined;
	pause: () => void;
	showBars: () => void;
}) {
	const [selected, select] = useState<{
		passage: Passage;
		top: number;
		left: number;
	}>();
	const [panel, open] = useState<{
		action: Action;
		item: Passage;
		choices: Passage[];
	}>();
	const [saved, notify] = useState(false);
	const dialog = useRef<HTMLDialogElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const source = "owner" in story ? (story.language ?? "en") : "en";
	const canTranslate = source !== "other";
	const translatedNote = panel?.action === "note" && panel.item.displayQuote;
	const reveal = useRef(showBars);
	useLayoutEffect(() => {
		reveal.current = showBars;
	}, [showBars]);
	useEffect(() => {
		const el = article.current;
		if (!el || panel) return;
		function clear() {
			select(undefined);
		}
		function change() {
			const selection = window.getSelection();
			if (!selection || selection.isCollapsed || selection.rangeCount !== 1)
				return clear();
			const range = selection.getRangeAt(0);
			const node = range.startContainer;
			const p = (
				node instanceof Element ? node : node.parentElement
			)?.closest<HTMLElement>("p[data-volume]");
			if (!p || !el?.contains(p) || !p.contains(range.endContainer))
				return clear();
			const item = passage(p, data, range);
			if (!item) return clear();
			const box = range.getBoundingClientRect();
			const top =
				box.bottom + 68 < innerHeight - 48
					? box.bottom + 10
					: Math.max(6, box.top - 62);
			reveal.current();
			select({
				passage: item,
				top,
				left: Math.min(
					innerWidth - 146,
					Math.max(146, box.left + box.width / 2),
				),
			});
		}
		document.addEventListener("selectionchange", change);
		el.addEventListener("scroll", clear);
		window.addEventListener("resize", clear);
		return () => {
			document.removeEventListener("selectionchange", change);
			el.removeEventListener("scroll", clear);
			window.removeEventListener("resize", clear);
		};
	}, [article, data, panel]);
	useLayoutEffect(() => {
		const d = dialog.current;
		if (!panel || !d) return;
		if (!d.open) d.showModal();
		if (panel.action === "note") d.querySelector("textarea")?.focus();
	}, [panel]);
	useEffect(() => {
		if (!saved) return;
		const timer = setTimeout(() => notify(false), 2300);
		return () => clearTimeout(timer);
	}, [saved]);
	function launch(action: Action, item: Passage, choices: Passage[] = []) {
		if (action === "note") pause();
		notify(false);
		open({ action, item, choices });
		select(undefined);
		window.getSelection()?.removeAllRanges();
	}
	function actions(item: Passage) {
		return (
			<>
				{canTranslate && (
					<button type="button" onClick={() => launch("compare", item)}>
						<Languages /> Translate
					</button>
				)}
				<button type="button" onClick={() => launch("note", item)}>
					<NotebookPen /> Add note
				</button>
			</>
		);
	}
	return (
		<>
			<button
				ref={trigger}
				className="volume-icon"
				type="button"
				aria-label="Passage tools"
				title="Translate or add a note"
				aria-haspopup="dialog"
				onClick={() => {
					const choices = article.current
						? visibleParagraphs(article.current).flatMap(
								(p) => passage(p, data) ?? [],
							)
						: [];
					if (choices[0]) launch("pick", choices[0], choices);
				}}
			>
				<NotebookPen />
			</button>
			{selected && (
				<div
					className="selection-actions"
					role="group"
					aria-label="Selected text"
					style={{ top: selected.top, left: selected.left }}
					onMouseDown={(e) => e.preventDefault()}
				>
					{actions(selected.passage)}
				</div>
			)}
			{saved && (
				<span className="note-saved" role="status">
					<Check /> Note saved to Library
				</span>
			)}
			{panel && (
				<dialog
					ref={dialog}
					className="passage-panel"
					aria-labelledby="passage-title"
					onClose={() => {
						open(undefined);
						trigger.current?.focus({ preventScroll: true });
					}}
					onKeyDown={(e) => e.stopPropagation()}
				>
					<header>
						<h2 id="passage-title">
							{
								{ pick: "This page", note: "Add note", compare: "Translation" }[
									panel.action
								]
							}
						</h2>
						<button
							className="volume-icon"
							type="button"
							aria-label="Close passage tools"
							onClick={() => dialog.current?.close()}
						>
							<X />
						</button>
					</header>
					{panel.action === "pick" ? (
						<label className="compare-target">
							Paragraph
							<select
								value={panel.item.block}
								onChange={(e) =>
									open({
										...panel,
										item: panel.choices.find(
											(c) => c.block === Number(e.currentTarget.value),
										)!,
									})
								}
							>
								{panel.choices.map((item) => (
									<option key={item.block} value={item.block}>
										{item.block + 1} · {item.text.slice(0, 36)}
									</option>
								))}
							</select>
						</label>
					) : (
						<small>
							Paragraph {panel.item.block + 1} ·{" "}
							{translatedNote
								? "Translation · Linked to original paragraph"
								: panel.item.translated
									? "Full original paragraph"
									: "Original"}
						</small>
					)}
					<blockquote
						lang={
							translatedNote
								? panel.item.displayLanguage
								: source === "other"
									? undefined
									: languageTag(source)
						}
					>
						{translatedNote || panel.item.text}
					</blockquote>
					{panel.action === "pick" ? (
						<div className="passage-actions">{actions(panel.item)}</div>
					) : panel.action === "compare" && canTranslate ? (
						<Comparison
							story={story}
							selection={panel.item}
							source={source}
							preferred={preferred}
							pause={pause}
						/>
					) : (
						<NoteDraft
							personal={"owner" in story}
							anchor={{
								book: story.bookId,
								...(!("owner" in story) &&
								(overlaps(panel.item, cardRange(panel.item.block)) ||
									panel.item.block === story.sourceOrdinal)
									? { idea: story.id }
									: {}),
								edition: story.editionId,
								block: panel.item.block,
								start: panel.item.start,
								end: panel.item.end,
								quote: panel.item.displayQuote ?? panel.item.text,
								...(panel.item.displayLanguage
									? { quoteLanguage: panel.item.displayLanguage }
									: {}),
							}}
							pause={pause}
							onSave={() => {
								dialog.current?.close();
								notify(true);
							}}
						/>
					)}
				</dialog>
			)}
		</>
	);
}
