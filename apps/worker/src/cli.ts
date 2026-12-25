import { release } from "@riffle/media/release";
import { catalogClips, resolveClip, Unavailable } from "@riffle/media/jobs";
import { bulbul, speechKey } from "@riffle/ai/speech";
import { mkdir, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { connect } from "@riffle/db";
import { report } from "./health";
import { jobHealth, resume } from "@riffle/db/jobs";
import { publish, RetiredEditionError } from "@riffle/db/prepared";
import { validateEdition } from "@riffle/core/edition";
import {
	narrationStore,
	CloudflareQueue,
	LocalStore,
	R2Store,
} from "@riffle/infrastructure";
import {
	getJob,
	submit,
	run,
	propose,
	review,
	approve,
	type Services,
} from "./process";
import { requestClip, withdraw } from "@riffle/media/jobs";
import { tick, Blocked } from "./loop";

function required(key: string) {
	const value = process.env[key];
	if (!value) throw Error("missing configuration");
	return value;
}
function storage() {
	if (process.env.RIFFLE_CLOUD === "enabled") {
		const accountId = required("CLOUDFLARE_ACCOUNT_ID");
		const options = {
			accountId,
			accessKeyId: required("R2_ACCESS_KEY_ID"),
			secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
		};
		const bucket = required("R2_PRIVATE_BUCKET");
		const publicBucket = required("R2_PUBLIC_BUCKET");
		if (bucket === publicBucket) throw Error("Separate buckets required");
		return {
			privateStore: new R2Store({ ...options, bucket }),
			mediaStore: new R2Store({
				...options,
				bucket: publicBucket,
				prefix: "development",
			}),
			queue: new CloudflareQueue({
				accountId,
				queueId: required("CLOUDFLARE_QUEUE_ID"),
				token: required("CLOUDFLARE_API_TOKEN"),
			}),
		};
	}
	return {
		privateStore: new LocalStore(".riffle/private"),
		mediaStore: new LocalStore(".riffle/media"),
		queue: undefined,
	};
}
async function write(path: string, data: unknown) {
	await writeFile(path, JSON.stringify(data, null, 2) + "\n", {
		mode: 0o600,
		flag: "wx",
	});
}
async function operate(
	s: Services,
	queue: CloudflareQueue | undefined,
	args: string[],
) {
	const [action, id = "", value = "", ...rest] = args;
	const { db, mediaStore } = s;
	switch (action) {
		case "upload": {
			const file = Bun.file(id);
			if (file.size > 16 * 1024 * 1024) throw new Blocked("invalid_input");
			return submit(
				s,
				extname(id).slice(1).toLowerCase(),
				await file.bytes(),
				await Bun.file(value).json(),
			);
		}
		case "health": {
			const result = report(await jobHealth(db));
			if (result.alerts.length) process.exitCode = 2;
			return JSON.stringify(result);
		}
		case "status": {
			const { status, attempts, error, kind, editionId } = await getJob(db, id);
			return { status, attempts, error, kind, editionId };
		}
		case "resume":
			return resume(db, id);
		case "analyze":
			return propose(s, id, Number(value) - 1);
		case "review": {
			if (!rest.length) throw new Blocked("invalid_input");
			return write(value, await review(s, id, rest));
		}
		case "approve": {
			const record = await approve(s, await Bun.file(id).json(), value);
			return record.review.hash;
		}
		case "export":
		case "publish": {
			if (!/^[a-f0-9]{64}$/.test(id)) throw new Blocked("invalid_input");
			const file = await s.privateStore.get("reviews/" + id + ".json");
			if (!file) throw new Blocked("review_required");
			const record = validateEdition(
				JSON.parse(new TextDecoder().decode(file)).accepted,
			);
			if (record.review.hash !== id) throw new Blocked("invalid_input");
			if (action === "publish") return publish(db, [record]);
			return write(value, record);
		}
		case "release": {
			if (queue) throw new Blocked("invalid_input");
			const catalog = () => catalogClips(db);
			if (id !== "preview" && id !== "activate" && id !== "generate")
				throw new Blocked("invalid_input");
			const { missingKeys, ...summary } = await release(
				mediaStore,
				catalog,
				id === "preview"
					? { kind: "preview" }
					: id === "activate"
						? { kind: "activate", hash: value, reviewHash: rest[0] ?? "" }
						: {
								kind: "generate",
								hash: value,
								limit: Number(rest[0] ?? 1),
								synthesize: (clip) => bulbul(clip, required("SARVAM_API_KEY")),
								approved: async (clip) => {
									try {
										const current = await resolveClip(
											db,
											clip.idea,
											clip.locale,
										);
										return (
											speechKey("bulbul", current.clip) ===
											speechKey("bulbul", clip)
										);
									} catch (error) {
										if (error instanceof Unavailable) return false;
										throw error;
									}
								},
							},
			);
			if (id === "preview" && value)
				await write(value, { ...summary, missingKeys });
			return summary;
		}
		case "clip": {
			if (value !== "en" && value !== "hi") throw new Blocked("invalid_input");
			return requestClip(db, id, value);
		}
		case "download": {
			const job = await getJob(db, id);
			if (job.kind !== "flux" || job.status !== "ready" || !job.output)
				throw new Blocked("invalid_input");
			const data = await mediaStore.get(job.output);
			if (!data) throw new Blocked("withdrawn");
			await writeFile(value, data, { flag: "wx", mode: 0o600 });
			return data.length;
		}
		case "withdraw":
			return withdraw(db, id, mediaStore, narrationStore());
		case "work":
			return tick(db, (job) => run(s, job), queue);
		case "serve": {
			let stop = false;
			process.once("SIGTERM", () => {
				stop = true;
			});
			process.once("SIGINT", () => {
				stop = true;
			});
			let wait = 250;
			let nextCheck = 0;
			let previous = "";
			while (!stop) {
				if (performance.now() >= nextCheck) {
					nextCheck = performance.now() + 60000;
					let warnings: string[];
					try {
						warnings = report(await jobHealth(db)).alerts;
					} catch {
						warnings = ["health_unavailable"];
					}
					const state = warnings.join(",");
					if (state !== previous)
						console.error("Worker health", state || "recovered");
					previous = state;
				}
				try {
					if (await tick(db, (job) => run(s, job), queue)) {
						wait = 250;
						continue;
					}
				} catch {
					console.error("Worker transport unavailable");
				}
				await Bun.sleep(wait);
				wait = Math.min(wait * 2, 2000);
			}
			return;
		}
		default:
			throw new Blocked("invalid_input");
	}
}
async function main() {
	await mkdir(".riffle", { mode: 0o700, recursive: true });
	const config = storage();
	const url = required("DATABASE_URL");
	if (
		!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname) &&
		process.env.RIFFLE_CLOUD !== "enabled"
	)
		throw new Blocked("invalid_input");
	const db = connect(url, 3);
	try {
		const result = await operate(
			{ db, ...config },
			config.queue,
			process.argv.slice(2),
		);
		console.log(result ?? "Done");
	} finally {
		await db.$client.close();
	}
}
main().catch((e: unknown) => {
	if (e instanceof Blocked) console.error(e.code);
	else if (e instanceof RetiredEditionError) console.error(e.message);
	else
		console.error(
			"Operator command failed. Check local settings, inputs, output path and job state.",
		);
	process.exitCode = 1;
});
