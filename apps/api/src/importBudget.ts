import type { Database } from "@riffle/db";
import { sql } from "drizzle-orm";

// One persistent test envelope across books, workers and retries. The fixed
// date keeps the counter separate from daily reporting. Units are micro-INR.
const ceiling = 10_000_000;
export const scanReserve = 1_200_000;
export const cardReserve = 131072 * 12 + 5000 * 30;

// Preflight for useful feedback. The worker still reserves atomically at dispatch.
export async function fitsImportBudget(
	db: Database,
	scans: number,
	cards: boolean,
) {
	const [row] = await db.execute(
		sql`select units from provider_usage where day=date '1970-01-01' and service='import_test_micro_inr'`,
	);
	return (
		Number(row?.units ?? 0) + scans * scanReserve + (cards ? cardReserve : 0) <=
		ceiling
	);
}

export async function reserveImport(db: Database, amount: number) {
	if (!Number.isSafeInteger(amount) || amount <= 0 || amount > ceiling)
		throw Error("Import spending limit");
	const rows =
		await db.execute(sql`insert into provider_usage(day,service,requests,units)
 values(date '1970-01-01','import_test_micro_inr',1,${amount})
 on conflict(day,service) do update set requests=provider_usage.requests+1,
 units=provider_usage.units+excluded.units
 where provider_usage.units+excluded.units<=${ceiling} returning units`);
	if (!rows.length) throw Error("Import spending limit");
	// Only release unused funds for a confirmed receipt. Missing receipts,
	// transport errors and interrupted jobs retain the entire reservation.
	let settled = false;
	return async (actual: number) => {
		if (
			settled ||
			!Number.isSafeInteger(actual) ||
			actual <= 0 ||
			actual > amount
		)
			throw Error("Invalid import receipt");
		settled = true;
		await db.execute(
			sql`update provider_usage set units=units-${amount - actual} where day=date '1970-01-01' and service='import_test_micro_inr'`,
		);
	};
}

// Server-owned environment only. Preview and local jobs share the test cap.
export function productionImports(
	env: Record<string, string | undefined> = process.env,
) {
	return (
		!env.CI &&
		env.RIFFLE_TEST_IMPORTS !== "true" &&
		(env.VERCEL_ENV ?? env.NODE_ENV) === "production"
	);
}

// Production OCR is a single lifetime allowance shared by all accounts.
// Serializing the read and update lets a final batch use the remaining pages.
// Reserve before submitting and retain the charge on ambiguous failures.
const productionOcrCeiling = 50_000_000;
export async function reserveOcr(
	db: Database,
	pages: number,
	env: Record<string, string | undefined> = process.env,
) {
	if (!Number.isSafeInteger(pages) || pages < 1 || pages > 20)
		throw Error("Invalid page count");
	if (!productionImports(env)) {
		await reserveImport(db, pages * scanReserve);
		return pages;
	}
	return db.transaction(async (tx) => {
		await tx.execute(
			sql`insert into provider_usage(day,service) values(date '1970-01-01','ocr_production_micro_inr') on conflict do nothing`,
		);
		const [row] = await tx.execute(
			sql`select units from provider_usage where day=date '1970-01-01' and service='ocr_production_micro_inr' for update`,
		);
		const spent = Number(row?.units);
		if (!Number.isSafeInteger(spent) || spent < 0)
			throw Error("Invalid OCR counter");
		const count = Math.min(
			pages,
			Math.floor((productionOcrCeiling - spent) / scanReserve),
		);
		if (count <= 0) return 0;
		await tx.execute(
			sql`update provider_usage set requests=requests+1,units=units+${count * scanReserve} where day=date '1970-01-01' and service='ocr_production_micro_inr'`,
		);
		return count;
	});
}
