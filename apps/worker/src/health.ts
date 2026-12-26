import { localSpend, localCeiling } from "@riffle/ai/budget";
import { Database } from "bun:sqlite";
import { statSync } from "node:fs";
import { join } from "node:path";
import type { jobHealth } from "@riffle/db/jobs";

const sources = {
	local: ["RIFFLE_LOCAL_LIMIT_INR", ""],
	"105b": [
		"RIFFLE_105B_LIMIT_INR",
		"select coalesce(sum(amount),0) used from calls",
	],
	prism: [
		"RIFFLE_PRISM_LIMIT_INR",
		"select coalesce(sum(amount),0) used from prism_calls",
	],
	bulbul: [
		"RIFFLE_BULBUL_LIMIT_INR",
		"select coalesce(sum(micro_inr),0) used from attempts",
	],
	flux: [
		"RIFFLE_DEEPGRAM_CHARACTER_LIMIT",
		"select coalesce(sum(characters),0) used from speech",
	],
} as const;
type Source = keyof typeof sources;
function usage(path: string, query: string) {
	if (!statSync(path, { throwIfNoEntry: false })) return 0;
	const db = new Database(path, { readonly: true });
	try {
		const row = db.query<{ used: number }, []>(query).get();
		if (!row || !Number.isSafeInteger(row.used) || row.used < 0)
			throw Error("Invalid usage");
		return row.used;
	} finally {
		db.close();
	}
}
function limitFor(source: Source, raw: string) {
	if (source === "local") return localCeiling(raw);
	if (source === "flux") return raw === "unlimited" ? null : Number(raw);
	if (!/^(0|[1-9]\d{0,8})(?:\.\d{1,6})?$/.test(raw)) return NaN;
	const scaled = Number(raw) * 1e6;
	return source === "105b" ? Math.floor(scaled) : Math.round(scaled);
}
function check(source: Source, dir: string, raw: string) {
	const unit = source === "flux" ? "characters" : "microINR";
	const limit = limitFor(source, raw);
	if (limit !== null && (!Number.isSafeInteger(limit) || limit < 0))
		return { unit, status: "invalid" };
	try {
		const used =
			source === "local"
				? localSpend(dir)
				: usage(join(dir, source + ".sqlite"), sources[source][1]);
		let status = "ok";
		if (limit === 0) status = "disabled";
		else if (limit !== null && used >= limit) status = "exhausted";
		else if (limit !== null && used >= limit * 0.8) status = "warning";
		return { unit, status, used, limit };
	} catch {
		return { unit, status: "unreadable" };
	}
}
export function report(
	jobs: Awaited<ReturnType<typeof jobHealth>>,
	dir = ".riffle",
	env: Record<string, string | undefined> = process.env,
) {
	const alerts: string[] = [];
	for (const key of [
		"dead",
		"overdueQueued",
		"expiredLeases",
		"retriedQueued",
	] as const)
		if (jobs[key] > 0) alerts.push(key);
	const budgets = Object.fromEntries(
		(Object.keys(sources) as Source[])
			.filter(
				(source) =>
					source !== "local" || env.RIFFLE_LOCAL_LIMIT_INR !== undefined,
			)
			.map((source) => {
				const result = check(source, dir, env[sources[source][0]] ?? "0");
				if (result.status !== "ok" && result.status !== "disabled")
					alerts.push(source + ":" + result.status);
				return [source, result];
			}),
	);
	return { jobs, budgets, alerts };
}
