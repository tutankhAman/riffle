import { Buffer } from "node:buffer";
export type Clip = {
	locale: "en" | "hi";
	text: string;
	scope: string;
	idea: string;
};
type Provider = "flux" | "bulbul";
type Send = (url: string, options: RequestInit) => Promise<Response>;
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
async function post(
	send: Send,
	url: string,
	headers: Record<string, string>,
	body: object,
) {
	const res = await send(url, {
		method: "POST",
		redirect: "error",
		headers: { ...headers, "content-type": "application/json" },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(45000),
	});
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
// Walk MPEG Layer III frames before accepting a chunked response. A header
// alone also appears on partial provider responses interrupted mid-frame.
const v1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const v2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
function mp3(bytes: Buffer) {
	const invalid = new Error("Invalid speech audio");
	let offset = 0;
	if (bytes.toString("ascii", 0, 3) === "ID3") {
		if (bytes.length < 10) throw invalid;
		for (const byte of bytes.subarray(6, 10)) {
			if (byte >= 128) throw invalid;
			offset = offset * 128 + byte;
		}
		offset += 10;
	}
	let frames = 0;
	while (offset + 4 <= bytes.length) {
		const header = bytes.readUInt32BE(offset);
		const version = (header >>> 19) & 3;
		if (header >>> 21 !== 2047 || version === 1 || ((header >>> 17) & 3) !== 1)
			throw invalid;
		const rate = [44100, 48000, 32000][(header >>> 10) & 3];
		const bitrate = (version === 3 ? v1 : v2)[(header >>> 12) & 15];
		if (!rate || !bitrate) throw invalid;
		const hz = rate / (version === 3 ? 1 : version === 2 ? 2 : 4);
		offset +=
			Math.floor(((version === 3 ? 144000 : 72000) * bitrate) / hz) +
			((header >>> 9) & 1);
		frames++;
	}
	if (offset !== bytes.length || frames < 4) throw invalid;
	return bytes;
}
export async function flux(
	{ text, locale }: Clip,
	key: string,
	send: Send = fetch,
) {
	if (
		send === fetch &&
		(process.env.RIFFLE_DEEPGRAM_ENABLED !== "true" ||
			process.env.NODE_ENV === "production" ||
			process.env.CI)
	)
		throw new Error("Development speech disabled");
	if (!key || !text.trim() || text.length > 2000)
		throw new Error("Invalid Flux input");
	const url =
		"https://api.deepgram.com/v2/speak?model=" +
		voices.flux[locale] +
		"&encoding=mp3&mip_opt_out=true";
	return mp3(
		await post(send, url, { Authorization: "Token " + key }, { text }),
	);
}
export async function bulbul(
	{ text, locale }: Clip,
	key: string,
	send: Send = fetch,
) {
	if (send === fetch) throw new Error("Live Bulbul budget unavailable");
	if (!key || !text.trim() || text.length > 2500)
		throw new Error("Invalid Bulbul input");
	const response = await post(
		send,
		"https://api.sarvam.ai/text-to-speech",
		{ "api-subscription-key": key },
		{
			text,
			model: "bulbul:v4-flash",
			speaker: voices.bulbul[locale],
			target_language_code: locale + "-IN",
			output_audio_codec: "mp3",
		},
	);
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
