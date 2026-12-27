import { useEffect, useEffectEvent, useState, type RefObject } from "react";
import { readingSegments } from "@riffle/core/speechSegments";
import {
	isNarrationLocale,
	narrationLanguages,
	narrationLocales,
	type NarrationLocale,
} from "@riffle/core/languages";
import type { ReadingBook } from "./bookmark";
import type { WindowData } from "./useBook";
import { visibleParagraphs } from "./pages";

export async function translateParagraph(
	story: ReadingBook,
	block: number,
	source: string,
	locale: NarrationLocale,
	signal: AbortSignal,
) {
	const parts = readingSegments(source);
	const result: string[] = [];
	for (const segment of parts.keys()) {
		const query = "?part=translation&block=" + block + "&segment=" + segment;
		const url =
			"owner" in story
				? "/v1/me/imports/" + story.id + "/audio"
				: "/v1/audio/" + encodeURIComponent(story.id) + "/" + locale;
		const response = await fetch(url + query, {
			method: "POST",
			redirect: "error",
			cache: "no-store",
			signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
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
	return result.join(" ");
}

export function useTranslation(
	story: ReadingBook,
	data: WindowData | undefined,
	article: RefObject<HTMLElement | null>,
	source: NarrationLocale | undefined,
) {
	const [target, choose] = useState<NarrationLocale>();
	const [consent, allow] = useState(false);
	const locale = "owner" in story && !consent ? undefined : target;
	const [lines, setLines] = useState(new Map<number, string>());
	const [status, setStatus] = useState<"loading" | "failed" | "idle">("idle");
	const [attempt, retry] = useState(0);
	const loaded = useEffectEvent(() => new Set(lines.keys()));
	useEffect(() => {
		const el = article.current;
		if (!locale || !data || !el) return;
		const controller = new AbortController();
		const pending = new Set<number>(),
			failed = new Set<number>();
		const completed = loaded();
		let timer = 0;
		function scan() {
			if (controller.signal.aborted || !el || !data || !locale) return;
			const visible = visibleParagraphs(el)
				.map((p) => Number(p.dataset.volume))
				.filter((id) => !completed.has(id));
			let missing = false;
			for (const id of visible) {
				if (failed.has(id)) {
					missing = true;
					continue;
				}
				if (pending.has(id) || pending.size >= 2) continue;
				const block = data.blocks.find((block) => block.ordinal === id);
				if (block?.ordinal !== id || !/\p{L}/u.test(block.text)) continue;
				pending.add(id);
				translateParagraph(story, id, block.text, locale, controller.signal)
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
			timer = window.setTimeout(scan, 180);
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
	return {
		locale,
		lines,
		control: (
			<>
				<label className="aa-toggle">
					Read in
					<select
						value={target ?? ""}
						onChange={(event) => {
							const value = event.currentTarget.value;
							setLines(new Map());
							setStatus("idle");
							choose(isNarrationLocale(value) ? value : undefined);
						}}
					>
						<option value="">
							Original{source ? " · " + narrationLanguages[source] : ""}
						</option>
						{narrationLocales
							.filter((code) => code !== source)
							.map((code) => (
								<option key={code} value={code}>
									{narrationLanguages[code]}
								</option>
							))}
					</select>
				</label>
				{target &&
					("owner" in story ? (
						<label>
							<input
								type="checkbox"
								checked={consent}
								onChange={(e) => {
									allow(e.currentTarget.checked);
									setLines(new Map());
									setStatus("idle");
								}}
							/>{" "}
							I have translation rights and agree to send visible passages to
							Sarvam for AI translation.
						</label>
					) : (
						<small>
							Sarvam translates visible paragraphs. The original stays visible
							until each translation is ready.
						</small>
					))}
			</>
		),
		notice: locale && status !== "idle" && (
			<div role="status" className="reading-translation">
				{status === "failed" ? (
					<button type="button" onClick={() => retry((n) => n + 1)}>
						{narrationLanguages[locale]} unavailable · Retry
					</button>
				) : (
					"Translating to " + narrationLanguages[locale] + "…"
				)}
			</div>
		),
	};
}
