import { LanguageMenu } from "./ChapterMenu";
import {
	useEffect,
	useEffectEvent,
	useRef,
	useState,
	type RefObject,
} from "react";
import { readingSegments } from "@riffle/core/speechSegments";
import {
	isNarrationLocale,
	narrationLanguages,
	narrationLocales,
	type NarrationLocale,
} from "@riffle/core/languages";
import type { ReadingBook } from "./bookmark";
import { volumeWindow, type WindowData } from "./useBook";
import type { Passage } from "../narration/Spoken";
import { visibleParagraphs } from "./pages";

async function translateParagraph(
	heading: boolean,
	story: ReadingBook,
	block: number,
	source: string,
	locale: NarrationLocale,
	signal: AbortSignal,
) {
	const parts = readingSegments(source);
	const result: string[] = [];
	for (const segment of parts.keys()) {
		const query =
			"?part=translation&block=" +
			block +
			"&segment=" +
			segment +
			(heading ? "&heading=1" : "");
		const url =
			"owner" in story
				? "/v1/me/imports/" + story.id + "/audio"
				: "/v1/audio/" + encodeURIComponent(story.id) + "/" + locale;
		const response = await fetch(url + query, {
			method: "POST",
			redirect: "error",
			cache: "no-store",
			signal: AbortSignal.any([
				signal,
				AbortSignal.timeout(locale === "hi" ? 75000 : 45000),
			]),
			headers:
				"owner" in story
					? {
							"x-reader": story.owner,
							"x-translation-consent": "sarvam",
							"x-narration-language": locale,
						}
					: {},
		});
		if (!response.ok) throw Error("Translation unavailable");
		const { text } = await response.json();
		if (typeof text !== "string" || !text.trim())
			throw Error("Empty translation");
		result.push(text);
	}
	return { text: result.join(" "), parts: result };
}

export function useTranslation(
	story: ReadingBook,
	data: WindowData | undefined,
	article: RefObject<HTMLElement | null>,
	source: NarrationLocale | undefined,
	preferred: NarrationLocale | undefined,
	onChange: () => void,
) {
	const [language, choose] = useState(
		"owner" in story ? source : (preferred ?? source),
	);
	const locale = language === source ? undefined : language;
	const [consent, allow] = useState(false);
	const [requested, request] = useState<NarrationLocale>();
	const permission = useRef<HTMLDialogElement>(null);
	// A saved preference is not permission to send an imported book.
	const offered = useRef(false);
	useEffect(() => {
		if (
			!data ||
			!("owner" in story) ||
			offered.current ||
			!preferred ||
			preferred === source
		)
			return;
		offered.current = true;
		request(preferred);
		permission.current?.showModal();
	}, [data, story, preferred, source]);
	const [lines, setLines] = useState(
		new Map<number | string, Awaited<ReturnType<typeof translateParagraph>>>(),
	);
	const [status, setStatus] = useState<"loading" | "failed" | "idle">("idle");
	const [attempt, retry] = useState(0);
	const loaded = useEffectEvent(() => new Set(lines.keys()));
	useEffect(() => {
		const el = article.current;
		if (!locale || !data || !el) return;
		const controller = new AbortController();
		const pending = new Set<number | string>(),
			failed = new Set<number | string>();
		const completed = loaded();
		let timer = 0;
		function scan() {
			if (controller.signal.aborted || !el || !data || !locale) return;
			const visible = visibleParagraphs(el, false, true);
			let missing = false;
			for (const node of visible) {
				const heading = node.dataset.heading !== undefined;
				const ordinal = Number(node.dataset.heading ?? node.dataset.volume);
				const block = data.blocks.find((b) => b.ordinal === ordinal);
				if (!block) continue;
				const source = heading ? block.chapter : block.text;
				const id = heading ? block.chapter : ordinal;
				if (completed.has(id) || !/\p{L}/u.test(source)) continue;
				if (failed.has(id)) {
					missing = true;
					continue;
				}
				if (pending.has(id) || pending.size >= 2) continue;
				pending.add(id);
				translateParagraph(
					heading,
					story,
					ordinal,
					source,
					locale,
					controller.signal,
				)
					.then((text) => {
						if (controller.signal.aborted) return;
						completed.add(id);
						setLines((old) => new Map(old).set(id, text));
					})
					.catch(() => failed.add(id))
					.finally(() => {
						pending.delete(id);
						schedule();
					});
			}
			setStatus(missing ? "failed" : pending.size ? "loading" : "idle");
		}
		function schedule() {
			if (controller.signal.aborted) return;
			clearTimeout(timer);
			timer = window.setTimeout(scan, 80);
		}
		const observer = new ResizeObserver(schedule);
		observer.observe(el);
		el.addEventListener("scroll", schedule);
		schedule();
		return () => {
			controller.abort();
			observer.disconnect();
			el.removeEventListener("scroll", schedule);
			clearTimeout(timer);
		};
	}, [story, data, article, locale, attempt]);
	// Playback can reach the next paragraph before it enters the viewport.
	async function locateSpeech(
		passage: Omit<Passage, "player">,
		signal: AbortSignal,
	) {
		const { block, segment, translation, translationOffset } = passage;
		if (
			!locale ||
			segment === undefined ||
			!translation ||
			translationOffset === undefined
		)
			throw Error("Missing translated audio");
		let line = lines.get(block);
		const original = data?.blocks.find((b) => b.ordinal === block)?.text;
		if (!line) {
			const source =
				original ??
				("owner" in story
					? story.blocks[block]?.text
					: (await volumeWindow(story, block, signal))?.blocks[0]?.text);
			if (!source) throw Error("Missing paragraph");
			line = await translateParagraph(
				false,
				story,
				block,
				source,
				locale,
				signal,
			);
			signal.throwIfAborted();
			const loaded = line;
			setLines((old) => new Map(old).set(block, loaded));
		}
		if (!line.parts[segment]?.startsWith(translation, translationOffset))
			throw Error("Audio does not match the page");
		const displayOffset = line.parts
			.slice(0, segment)
			.reduce((n, part) => n + part.length + 1, translationOffset);
		return {
			displayOffset,
			offset: original
				? Math.floor((displayOffset * original.length) / line.text.length)
				: passage.offset,
		};
	}
	function apply(next: NarrationLocale | undefined) {
		onChange();
		setLines(new Map());
		setStatus(next === source ? "idle" : "loading");
		choose(next);
	}
	const picker = (
		<LanguageMenu
			label="Read and listen in"
			value={language ?? ""}
			options={[
				...(!source ? [{ value: "", name: "Original" }] : []),
				...narrationLocales.map((code) => ({
					value: code,
					name: narrationLanguages[code],
				})),
			]}
			onChange={(value) => {
				const next = isNarrationLocale(value) ? value : undefined;
				document
					.querySelector<HTMLDialogElement>(".volume .aa-panel[open]")
					?.close();
				if ("owner" in story && next && next !== source && !consent) {
					request(next);
					permission.current?.showModal();
					return;
				}
				apply(next);
			}}
		/>
	);
	return {
		language,
		locateSpeech,
		locale,
		lines,
		picker,
		control: <div className="aa-toggle">Read and listen in{picker}</div>,
		permission: "owner" in story && (
			<dialog
				className="translation-permission"
				ref={permission}
				aria-label="Translate private book"
				onKeyDown={(e) => e.stopPropagation()}
			>
				<form method="dialog">
					<strong>
						Read and listen in {requested && narrationLanguages[requested]}?
					</strong>
					<p>
						I have translation rights and agree to send visible passages to
						Sarvam for AI translation.
					</p>
					<button type="submit">Cancel</button>
					<button
						type="submit"
						className="primary"
						onClick={() => {
							allow(true);
							apply(requested);
						}}
					>
						Agree and translate
					</button>
				</form>
			</dialog>
		),
		notice: locale && status !== "idle" && (
			<div role="status" className="reading-translation">
				{status === "failed" ? (
					<button
						type="button"
						onClick={() => {
							setStatus("loading");
							retry((n) => n + 1);
						}}
					>
						{narrationLanguages[locale]} unavailable · Retry
					</button>
				) : (
					"Translating to " + narrationLanguages[locale] + "…"
				)}
			</div>
		),
	};
}
