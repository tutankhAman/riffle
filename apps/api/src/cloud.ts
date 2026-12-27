import type { Database } from "@riffle/db";
import type { Store } from "@riffle/infrastructure";
import { sql } from "drizzle-orm";

// A capped local server must never bypass its ledgers via hosted billing.
export const cloud =
	process.env.RIFFLE_LOCAL_LIMIT_INR === undefined &&
	!!process.env.GATEWAY_KEY &&
	!!process.env.SARVAM_API_KEY &&
	!process.env.CI;
async function gateway(path: string, method: string, body?: Uint8Array) {
	if (
		!process.env.GATEWAY_KEY ||
		process.env.CI ||
		!/^[-a-zA-Z0-9_./]+$/.test(path) ||
		path.includes("..")
	)
		throw Error("Invalid object request");
	const response = await fetch(
		"https://riffle-private.tutankhaman.workers.dev/" + path,
		{
			method,
			redirect: "error",
			signal: AbortSignal.timeout(30000),
			headers: { authorization: "Bearer " + process.env.GATEWAY_KEY },
			...(body ? { body: new Uint8Array(body) } : {}),
		},
	);
	if (!response.ok && !(method === "GET" && response.status === 404))
		throw Error("Storage unavailable");
	return response;
}
export const storage: Store = {
	async get(key) {
		const r = await gateway(key, "GET");
		return r.status === 404 ? null : r.bytes();
	},
	async put(key, data) {
		await gateway(key, "PUT", data);
	},
	async remove(key) {
		await gateway(key, "DELETE");
	},
};
export async function dispatch(
	type: "expire" | "process" | "purge",
	id: string,
	generation?: string,
) {
	await gateway(
		"dispatch",
		"POST",
		new TextEncoder().encode(JSON.stringify({ type, id, generation })),
	);
}
export async function purge(db: Database) {
	const rows = await db.execute(sql`select book from media_purges limit 20`);
	for (const row of rows) {
		await dispatch("purge", String(row.book));
		await db.execute(sql`delete from media_purges where book=${row.book}`);
	}
}
export async function usage(
	db: Database,
	service:
		| "105b"
		| "bulbul"
		| "prism"
		| "document"
		| "saaras"
		| "dictate"
		| "translate"
		| "voice",
	units: number,
) {
	await db.execute(
		sql`insert into provider_usage(service,requests,units) values(${service},1,${units}) on conflict(day,service) do update set requests=provider_usage.requests+1,units=provider_usage.units+excluded.units`,
	);
}
export function scoped(prefix: string): Store {
	return {
		get: (key) => storage.get(prefix + key),
		put: (key, data, type) => storage.put(prefix + key, data, type),
		remove: (key) => storage.remove(prefix + key),
	};
}
