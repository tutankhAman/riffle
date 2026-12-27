import { localCeiling, reserveReading } from "@riffle/ai/budget";
import type { Database } from "@riffle/db";
import { sql } from "drizzle-orm";
import { cloud, usage } from "./cloud";

export function readingLimit() {
	return localCeiling(
		(cloud
			? process.env.RIFFLE_READING_DAILY_INR
			: process.env.RIFFLE_READING_LIMIT_INR) ?? "0",
	);
}

export function readingKey() {
	return !process.env.CI && readingLimit() > 0
		? process.env.SARVAM_API_KEY
		: undefined;
}

// One atomic daily reservation across hosted instances. Timeouts still count.
export async function meterReading(
	db: Database,
	service: "translate" | "dictate" | "saaras" | "voice" | "105b",
	units: number,
	amount: number,
) {
	if (
		!Number.isSafeInteger(amount) ||
		amount < 1 ||
		!(amount <= readingLimit())
	)
		throw Error("Reader budget unavailable");
	if (!cloud) return reserveReading(service, amount);
	const rows =
		await db.execute(sql`insert into provider_usage(service,requests,units) values('reading_micro_inr',1,${amount})
	on conflict(day,service) do update set requests=provider_usage.requests+1,units=provider_usage.units+excluded.units
	where provider_usage.units+excluded.units<=${readingLimit()} returning units`);
	if (!rows.length) throw Error("Daily reader budget exhausted");
	await usage(db, service, units);
}
