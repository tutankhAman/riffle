import { BudgetExhausted, withLocalBudget, openLedger } from "./localBudget";
export { BudgetExhausted };
import {
	isNarrationLocale,
	readerVoices,
	type ReaderVoice,
	type NarrationLocale,
} from "@riffle/core/languages";

import { reserveSpeech } from "./budget";
import { mp3 } from "./mp3";
import { Buffer } from "node:buffer";
export type Clip = {
	locale: "en" | "hi";
	text: string;
	scope: string;
	idea: string;
	reelGenre?: string | undefined;
	readerVoice?: ReaderVoice | undefined;
};
export type BulbulClip = Omit<Clip, "locale"> & { locale: NarrationLocale };
type Provider = "flux" | "bulbul";

const voices = {
	flux: { en: "flux-haley-en", hi: "flux-divya-hi" },
	bulbul: readerVoices.girish.speaker,
};
// English selections are independent of the existing multilingual and Hindi defaults.
const reelVoices = new Map<
	string,
	readonly [english: string, hindi: string, other?: string]
>([
	[
		"romance",
		[
			readerVoices.neha.speaker,
			"sanchita_hi_romantic",
			"ishita_enhi_companion",
		],
	],
	[
		"fiction",
		[
			readerVoices.chandrika.speaker,
			"shubh_hi_stories_mixed",
			"aditi_en_stories",
		],
	],
	[
		"mystery",
		[readerVoices.varun.speaker, "mukul_hi_suspense", "rustom_en_suspense"],
	],
	[
		"psychology",
		[readerVoices.shubh.speaker, "simran_hi_narration", "simran_en_therapist"],
	],
	["philosophy", [readerVoices.shubh.speaker, "ratan_hi_latenight_warm"]],
	[
		"business",
		[readerVoices.simran.speaker, "ashok_hi_news", "kalpit_en_edtech"],
	],
	[
		"self-improvement",
		[readerVoices.shubh.speaker, "ritu_hi_reels", "ritu_en_reels"],
	],
	[
		"science",
		[readerVoices.girish.speaker, "ishita_hi_edtech", "aparna_en_edtech"],
	],
	["history", [voices.bulbul, "anand_hi_documentary"]],
	["biography", ["sarang_en_narration", "roopa_hi_narration"]],
]);
function bulbulVoice({ reelGenre, locale, readerVoice }: BulbulClip) {
	if (readerVoice) return readerVoices[readerVoice].speaker;
	const pair = reelVoices.get(reelGenre?.toLowerCase() ?? "");
	if (!pair) return voices.bulbul;
	const [english, hindi, other = english] = pair;
	return locale === "hi" ? hindi : locale === "en" ? english : other;
}
export function speechKey(provider: Provider, clip: BulbulClip) {
	const { locale, text, scope, idea } = clip;
	let voice: string = bulbulVoice(clip);
	if (provider === "flux") {
		if (locale !== "en" && locale !== "hi")
			throw Error("Unsupported Flux locale");
		voice = voices.flux[locale];
	}
	const model = provider === "flux" ? "flux-v2" : "bulbul:v4-flash";
	const hash = new Bun.CryptoHasher("sha256")
		.update(JSON.stringify([model, voice, locale, text, scope, idea, "mp3-v1"]))
		.digest("hex");
	return provider + "/" + hash + ".mp3";
}
// A reviewed translation can only play the recording of this exact text,
// language, edition and voice. A new revision falls back to text alone.
export function comparisonClip(
	scope: string,
	locale: NarrationLocale,
	text: string,
) {
	const clip = { scope, locale, text, idea: "comparison" };
	const file = locale + "-" + speechKey("bulbul", clip).slice(7, 23) + ".mp3";
	return { clip, file };
}
const limit = 8 * 1024 * 1024;
function post(url: string, headers: Record<string, string>, body: object) {
	return fetch(url, {
		method: "POST",
		redirect: "error",
		headers: { ...headers, "content-type": "application/json" },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(45000),
	});
}
async function readAudio(res: Response) {
	if (res.status !== 200 || res.headers.has("content-range") || !res.body) {
		await res.body?.cancel();
		throw new Error("Speech HTTP " + res.status);
	}
	const reader = res.body.getReader();
	const chunks: Uint8Array[] = [];
	let length = 0;
	while (true) {
		const part = await reader.read();
		if (part.done) break;
		length += part.value.length;
		if (length > limit) {
			await reader.cancel();
			throw new Error("Oversized audio response");
		}
		chunks.push(part.value);
	}
	return Buffer.concat(chunks);
}
export function fluxURL(locale: Clip["locale"]) {
	return (
		"https://api.deepgram.com/v2/speak?model=" +
		voices.flux[locale] +
		"&encoding=mp3&mip_opt_out=true"
	);
}
export async function flux(clip: Clip, key: string) {
	return decodeSpeech("flux", await streamFlux(clip, key));
}
export async function streamFlux(clip: Clip, key: string) {
	if (
		process.env.RIFFLE_DEEPGRAM_ENABLED !== "true" ||
		process.env.NODE_ENV === "production" ||
		process.env.CI
	)
		throw Error("Development speech disabled");
	const { text, locale } = clip;
	if (!key || !text.trim() || text.length > 2000)
		throw Error("Invalid Flux input");
	reserveSpeech(
		".riffle/flux.sqlite",
		process.env.RIFFLE_DEEPGRAM_CHARACTER_LIMIT,
		speechKey("flux", clip),
		Array.from(text).length,
	);
	return post(fluxURL(locale), { Authorization: "Token " + key }, { text });
}
export function bulbulPayload(clip: BulbulClip) {
	const { text, locale } = clip;
	if (
		!text.trim() ||
		Array.from(text).length > 2500 ||
		!isNarrationLocale(locale)
	)
		throw Error("Invalid Bulbul input");
	return {
		text,
		model: "bulbul:v4-flash",
		speaker: bulbulVoice(clip),
		language_code: locale + "-IN",
		output_audio_codec: "mp3",
	};
}
export async function decodeSpeech(provider: Provider, res: Response) {
	const response = await readAudio(res);
	if (provider === "flux") return mp3(response);

	let data: unknown;
	try {
		data = JSON.parse(response.toString()).audios;
	} catch {
		throw new Error("Invalid Bulbul audio response");
	}
	if (!Array.isArray(data) || data.length !== 1 || typeof data[0] !== "string")
		throw new Error("Missing Bulbul audio");
	return mp3(Buffer.from(data[0], "base64"));
}

// Bulbul v4 Flash on the base plan, INR 2/1,000 characters before tax.
// Reserve in whole micro-rupees. A lost response may still be billed.
export function bulbulCost(characters: number) {
	const base = characters * 2000;
	const reserved = characters * 2400;
	if (
		!Number.isSafeInteger(characters) ||
		characters < 0 ||
		!Number.isSafeInteger(reserved)
	)
		throw Error("Invalid Bulbul count");
	return { estimateINR: base / 1e6, reserveINR: reserved / 1e6, reserved };
}
export function reserveBulbul(
	path: string,
	policy: string | undefined,
	clip: BulbulClip,
) {
	const ceiling = Math.round(Number(policy) * 1e6);
	if (
		!policy ||
		!/^\d+(?:\.\d{1,6})?$/.test(policy) ||
		!Number.isSafeInteger(ceiling) ||
		ceiling <= 0
	)
		throw Error("Bulbul spending disabled");
	const characters = Array.from(bulbulPayload(clip).text).length;
	const { reserved } = bulbulCost(characters);
	const db = openLedger(
		path,
		`pragma busy_timeout=5000;
 create table if not exists attempts(
 asset text not null,scope text not null,idea text not null,locale text not null,
 characters integer not null,micro_inr integer not null,requested_at text default current_timestamp);
 create index if not exists by_asset on attempts(asset,requested_at)`,
	);
	try {
		const asset = speechKey("bulbul", clip);
		withLocalBudget(path, reserved, () =>
			db
				.transaction(() => {
					// Another local CLI may have observed the same cache miss. Keep
					// the claim longer than the provider's 45-second request timeout.
					if (
						db
							.query(
								"select 1 from attempts where asset=? and requested_at>datetime('now','-60 seconds') limit 1",
							)
							.get(asset)
					)
						throw Error("Bulbul request in progress");
					const spent = db
						.query<{ total: number }, []>(
							"select coalesce(sum(micro_inr),0) total from attempts",
						)
						.get()!.total;
					if (spent + reserved > ceiling)
						throw new BudgetExhausted("Bulbul budget exhausted");
					db.run(
						"insert into attempts(asset,scope,idea,locale,characters,micro_inr) values(?,?,?,?,?,?)",
						[asset, clip.scope, clip.idea, clip.locale, characters, reserved],
					);
				})
				.immediate(),
		);
	} finally {
		db.close();
	}
}
export async function bulbul(clip: BulbulClip, key: string) {
	return decodeSpeech("bulbul", await requestBulbul(clip, key, false));
}
export function streamBulbul(clip: BulbulClip, key: string, recorded = false) {
	return requestBulbul(clip, key, true, recorded);
}
function requestBulbul(
	clip: BulbulClip,
	key: string,
	stream: boolean,
	recorded = false,
) {
	if (process.env.CI || !key || !/^[!-~]+$/.test(key))
		throw Error("Bulbul disabled");
	const payload = bulbulPayload(clip);
	if (!recorded)
		reserveBulbul(
			".riffle/bulbul.sqlite",
			process.env.RIFFLE_BULBUL_LIMIT_INR,
			clip,
		);
	return post(
		"https://api.sarvam.ai/text-to-speech" + (stream ? "/stream" : ""),
		{ "api-subscription-key": key },
		payload,
	);
}
export { mp3 };
