import { isPrepared, type Story } from "@riffle/core/catalog";
import type { NarrationLocale } from "@riffle/core/languages";
import { useEffect, useState } from "react";
import { sampleRecall } from "./model";

export type RecallText = {
	question: string;
	captured: string;
	missing: string;
	reason?: string;
};

export function useRecallText(
	story: Story,
	language: NarrationLocale,
	active: boolean,
) {
	const url =
		isPrepared(story) && language !== "en"
			? "/v1/recall/" + encodeURIComponent(story.id) + "/" + language
			: undefined;
	const [result, setResult] = useState<{
		url: string;
		text: RecallText | null;
	}>();
	const translated = url && result?.url === url ? result.text : undefined;
	useEffect(() => {
		if (!active || !url || translated !== undefined) return;
		const controller = new AbortController();
		async function load(path: string) {
			try {
				const response = await fetch(path, {
					method: "POST",
					redirect: "error",
					signal: AbortSignal.any([
						controller.signal,
						AbortSignal.timeout(45000),
					]),
				});
				if (!response.ok) throw Error();
				const text: RecallText = await response.json();
				if (
					![text.question, text.captured, text.missing].every(
						(value) => typeof value === "string" && value.trim(),
					) ||
					(text.reason !== undefined && typeof text.reason !== "string")
				)
					throw Error();
				if (!controller.signal.aborted) setResult({ url: path, text });
			} catch {
				if (!controller.signal.aborted) setResult({ url: path, text: null });
			}
		}
		void load(url);
		return () => controller.abort();
	}, [url, active, translated]);
	const original = isPrepared(story)
		? { question: story.prompt, captured: story.answer, missing: story.reveal }
		: sampleRecall(story.id, language);
	return {
		text: translated ?? original,
		pending: !!url && translated === undefined,
		failed: translated === null,
		retry: () => {
			setResult(undefined);
		},
	};
}
