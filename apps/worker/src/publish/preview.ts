import { publishSpeech } from "./publicMedia";
import { mkdir, rename } from "node:fs/promises";
import { bulbul } from "@riffle/ai/speech";
import { reserveReading } from "@riffle/ai/budget";
import { z } from "zod";

const edition = "pride-and-prejudice-v1";
const script =
	"A wealthy stranger rents the house next door. Before anyone has met him, the neighbours have already decided what he needs. A wife. Listen closely to Jane Austen’s opening lines. Whose wishes are we really hearing?";
const revision = new Bun.CryptoHasher("sha256")
	.update(script)
	.digest("hex")
	.slice(0, 12);
const folder = ".riffle/previews/" + edition + "-" + revision;
const output = "apps/web/src/reader/previews";
const endpoint = "https://api.sarvam.ai/dubbing/jobs";
const key = process.env.SARVAM_API_KEY;

export const dubOptions = {
	src_lang: "en-IN",
	target_langs: ["hi-IN"],
	export_options: ["audio", "srt"],
	voice_cloning: false,
	voice_id: "ishita",
	num_speakers: 1,
	editor_flow: false,
	job_name: "Riffle " + edition + " " + revision,
};

async function api(path: string, method = "GET", body?: object) {
	if (!key || process.env.CI) throw Error("Dubbing disabled");
	const response = await fetch(endpoint + path, {
		method,
		redirect: "error",
		headers: {
			"api-subscription-key": key,
			...(body ? { "content-type": "application/json" } : {}),
		},
		...(body ? { body: JSON.stringify(body) } : {}),
		signal: AbortSignal.timeout(30000),
	});
	if (!response.ok) throw Error("Dubbing HTTP " + response.status);
	return (await response.json()).data;
}

function seconds(file: string) {
	const result = Bun.spawnSync([
		"ffprobe",
		"-v",
		"error",
		"-show_entries",
		"format=duration",
		"-of",
		"csv=p=0",
		file,
	]);
	const time = Number(result.stdout.toString());
	if (result.exitCode || !Number.isFinite(time) || time < 1 || time > 30)
		throw Error("Check preview duration");
	return time;
}
export function exportLinks(data: unknown) {
	const rows = z
		.object({
			exports: z.array(
				z.object({
					target_language: z.string(),
					export_type: z.string(),
					status: z.string(),
					is_stale: z.boolean().optional(),
					download_url: z.string().nullish(),
				}),
			),
		})
		.parse(data).exports;
	const links = new Map<string, string>();
	for (const row of rows) {
		if (
			row.target_language !== "hi-IN" ||
			row.is_stale ||
			!["audio", "srt"].includes(row.export_type)
		)
			continue;
		if (row.status === "failed") throw Error("Dub export failed");
		if (row.status === "completed" && row.download_url?.startsWith("https://"))
			links.set(row.export_type, row.download_url);
	}
	return links;
}
async function prepare() {
	if (process.env.CI || !key || !Number(process.env.RIFFLE_READING_LIMIT_INR))
		throw Error("Configure local publishing limits and key");
	await mkdir(folder, { recursive: true });
	const file = Bun.file(folder + "/en.mp3");
	if (!(await file.exists())) {
		const bytes = await bulbul(
			{ locale: "en", text: script, scope: edition, idea: "preview" },
			key,
		);
		await Bun.write(file, bytes);
	}
	const duration = seconds(folder + "/en.mp3");
	console.log("English preview", duration, "seconds");
	const state = Bun.file(folder + "/job");
	let job: string;
	if (await state.exists()) job = await state.text();
	else {
		const data = await api("", "POST", dubOptions);
		job = z
			.string()
			.regex(/^[\w-]+$/)
			.parse(data.job_id);
		const upload = z.url().parse(data.upload_url);
		if (!upload.startsWith("https://")) throw Error("Invalid upload URL");
		const response = await fetch(upload, {
			method: "PUT",
			headers: { "content-type": "audio/mpeg", "x-ms-blob-type": "BlockBlob" },
			body: file,
			redirect: "error",
			signal: AbortSignal.timeout(45000),
		});
		if (!response.ok) throw Error("Dub upload failed: " + response.status);
		// ₹40 per source minute plus a 20% allowance, one target language.
		reserveReading("dubbing", Math.ceil(duration) * 800000);
		await Bun.write(state, job);
	}
	if (!/^[\w-]+$/.test(job)) throw Error("Invalid job ID");
	const path = "/" + job;
	let status = (await api(path + "/live-status")).status;
	if (status === "not_started") await api(path + "/start", "POST");
	for (let attempt = 0; attempt < 90; attempt++) {
		status = (await api(path + "/live-status")).status;
		console.log("Dub", status);
		if (["failed", "deleted", "partial_failure"].includes(status))
			throw Error("Dub failed");
		if (status === "completed") {
			const links = exportLinks(await api(path + "/export-status?limit=10"));
			if (links.size === 2) {
				for (const [type, url] of links) {
					const media = await fetch(url, {
						redirect: "error",
						signal: AbortSignal.timeout(30000),
					});
					if (!media.ok) throw Error("Export unavailable");
					await Bun.write(
						folder + "/hi." + (type === "audio" ? "wav" : "srt"),
						media,
					);
				}
				console.log(
					"Review English audio, Hindi audio and captions in",
					folder,
					"before running --publish.",
				);
				return;
			}
		}
		await Bun.sleep(4000);
	}
	throw Error("Run again to resume polling the same job");
}
async function publish() {
	const job = await Bun.file(folder + "/job").text();
	const hi = (await Bun.file(folder + "/hi.srt").text())
		.replace(/^\uFEFF/, "")
		.split(/\r?\n/)
		.filter((line) => !/^\d+$/.test(line.trim()) && !line.includes("-->"))
		.join(" ")
		.replace(/\s+/g, " ")
		.trim();
	if (!hi || !/\p{Script=Devanagari}/u.test(hi))
		throw Error("Missing Hindi captions");
	const encoded = Bun.spawnSync([
		"ffmpeg",
		"-v",
		"error",
		"-y",
		"-i",
		folder + "/hi.wav",
		"-ac",
		"1",
		"-b:a",
		"96k",
		folder + "/hi.mp3",
	]);
	if (encoded.exitCode) throw Error("Unable to encode Hindi dub");
	await mkdir(output, { recursive: true });
	const tracks = [];
	const files = new Map<string, Uint8Array>();
	for (const locale of ["en", "hi"]) {
		const file = folder + "/" + locale + ".mp3";
		const duration = Math.round(seconds(file));
		files.set(edition + "-" + locale + ".mp3", await Bun.file(file).bytes());
		tracks.push({
			locale,
			duration,
			transcript: locale === "en" ? script : hi,
		});
	}
	await publishSpeech("previews", files);
	const manifest = {
		edition,
		revision,
		provider: "Sarvam Content Studio",
		jobFingerprint: new Bun.CryptoHasher("sha256")
			.update(job)
			.digest("hex")
			.slice(0, 16),
		tracks,
	};
	await Bun.write(
		output + "/preview.tmp",
		JSON.stringify(manifest, null, "\t") + "\n",
	);
	await rename(output + "/preview.tmp", output + "/preview.json");
}
if (import.meta.main) {
	if (process.argv[2] === "--publish") await publish();
	else if (process.argv[2] === "--prepare") await prepare();
	else throw Error("Choose --prepare or --publish");
}
