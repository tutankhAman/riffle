import type { NarrationLocale, ReaderVoice } from "@riffle/core/languages";
import { streamAudio } from "./stream";

export type Cursor = {
	block: number;
	segment: number;
	phrase?: number | undefined;
};
function field(headers: Headers, key: string) {
	const raw = headers.get(key);
	if (!raw || !/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)))
		throw Error("Invalid position");
	return Number(raw);
}

export function parsePosition(
	headers: Headers,
	expected?: Cursor,
	seeking = false,
) {
	const translated = headers.has("X-Phrase");
	const phrase = translated ? field(headers, "X-Phrase") : 0;
	const count = translated ? field(headers, "X-Phrase-Count") : 1;
	if (
		phrase >= count ||
		(!seeking && expected && (expected.phrase ?? 0) !== phrase)
	)
		throw Error("Wrong audio phrase");
	const position = {
		block: field(headers, "X-Block"),
		segment: field(headers, "X-Segment"),
		...(translated ? { phrase } : {}),
	};
	if (
		expected &&
		(expected.block !== position.block || expected.segment !== position.segment)
	)
		throw Error("Wrong audio segment");
	if (phrase + 1 < count)
		return { position, next: { ...position, phrase: phrase + 1 } };
	if (!headers.has("X-Next-Block") && !headers.has("X-Next-Segment"))
		return { position, next: null };
	const next = {
		block: field(headers, "X-Next-Block"),
		segment: field(headers, "X-Next-Segment"),
	};
	if (
		!(next.block === position.block && next.segment === position.segment + 1) &&
		!(next.block > position.block && next.segment === 0)
	)
		throw Error("Invalid next position");
	return { position, next };
}

export function prepare(
	idea: string,
	start?: Cursor,
	privateReader?: string,
	locale: NarrationLocale = "en",
	fraction?: number,
	voice?: ReaderVoice,
) {
	let failure = "Audio unavailable";
	const player = new Audio();
	player.preload = "auto";
	const controller = new AbortController();
	const signal = AbortSignal.any([
		controller.signal,
		AbortSignal.timeout(60000),
	]);
	const query = new URLSearchParams({ part: "book" });
	if (voice && voice !== "girish") query.set("voice", voice);
	if (start) {
		query.set("block", String(start.block));
		query.set("segment", String(start.segment));
		if (start.phrase !== undefined) query.set("phrase", String(start.phrase));
		if (fraction !== undefined) query.set("fraction", String(fraction));
	}
	async function load() {
		const response = await fetch(
			privateReader
				? "/v1/me/imports/" + encodeURIComponent(idea) + "/audio?" + query
				: "/v1/audio/" + encodeURIComponent(idea) + "/" + locale + "?" + query,
			{
				method: "POST",
				...(privateReader
					? {
							headers: {
								"x-reader": privateReader,
								"x-narration-consent": "sarvam",
								"x-narration-language": locale,
							},
						}
					: {}),
				signal,
				cache: "no-store",
				redirect: "error",
			},
		);
		signal.throwIfAborted();
		if (
			(response.status === 429 || response.status === 503) &&
			response.headers.get("content-type")?.includes("application/json")
		) {
			const data = await response.json();
			if (data?.error === "budget_exhausted")
				failure = "Narration budget reached";
			if (data?.error === "generation_disabled")
				failure = "Only saved audio is available";
		}
		if (
			response.status !== 200 ||
			!/^audio\/mpeg\b/i.test(response.headers.get("Content-Type") ?? "")
		)
			throw Error("Audio unavailable");
		const point = parsePosition(
			response.headers,
			start,
			fraction !== undefined,
		);
		await streamAudio(player, response, signal);
		signal.throwIfAborted();
		const text = decodeURIComponent(
			response.headers.get("X-Speech-Text") ?? "",
		);
		const offset = Number(response.headers.get("X-Speech-Offset"));
		const translation = decodeURIComponent(
			response.headers.get("X-Translation") ?? "",
		);
		return {
			...point,
			passage: {
				block: point.position.block,
				text,
				offset,
				translation,
				...(point.position.phrase !== undefined
					? {
							segment: point.position.segment,
							translationOffset: field(
								response.headers,
								"X-Translation-Offset",
							),
							phraseCount: field(response.headers, "X-Phrase-Count"),
						}
					: {}),
			},
		};
	}
	// A failed lookahead must not interrupt the current clip or start retries.
	const ready = load().catch(() => null);
	function dispose() {
		controller.abort();
		player.pause();
		if (player.src) URL.revokeObjectURL(player.src);
		player.removeAttribute("src");
		player.load();
	}
	return {
		player,
		ready,
		dispose,
		signal: controller.signal,
		get failure() {
			return failure;
		},
	};
}
