import { reserveSpeech } from "./budget";
import { mp3 } from "./mp3";
import { Buffer } from "node:buffer";
export type Clip = {
	locale: "en" | "hi";
	text: string;
	scope: string;
	idea: string;
};
type Provider = "flux" | "bulbul";

const voices = {
	flux: { en: "flux-haley-en", hi: "flux-divya-hi" },
	bulbul: { en: "shubh_enhi_ads", hi: "shubh_enhi_ads" },
};
export function speechKey(
	provider: Provider,
	{ locale, text, scope, idea }: Clip,
) {
	const model = provider === "flux" ? "flux-v2" : "bulbul:v4-flash";
	const hash = new Bun.CryptoHasher("sha256")
		.update(
			JSON.stringify([
				model,
				voices[provider][locale],
				locale,
				text,
				scope,
				idea,
				"mp3-v1",
			]),
		)
		.digest("hex");
	return provider + "/" + hash + ".mp3";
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
	return decodeSpeech(
		"flux",
		await post(fluxURL(locale), { Authorization: "Token " + key }, { text }),
	);
}
export function bulbulPayload({ text, locale }: Clip) {
	if (!text.trim() || text.length > 2500) throw Error("Invalid Bulbul input");
	return {
		text,
		model: "bulbul:v4-flash",
		speaker: voices.bulbul[locale],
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
