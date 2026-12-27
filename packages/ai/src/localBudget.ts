import { Database } from "bun:sqlite";
import { statSync } from "node:fs";
import { dirname, join } from "node:path";

export class BudgetExhausted extends Error {}

const ledgers = {
	reading: "select coalesce(sum(amount),0) spent from reading_calls",
	"105b": "select coalesce(sum(amount),0) spent from calls",
	prism: "select coalesce(sum(amount),0) spent from prism_calls",
	bulbul: "select coalesce(sum(micro_inr),0) spent from attempts",
};

// Read the original ledgers, including pre-cap charges and outstanding
// reservations. Settlement can only reduce a reservation.
function spent(dir: string) {
	let total = 0;
	for (const [service, sql] of Object.entries(ledgers)) {
		const file = join(dir, service + ".sqlite");
		if (!statSync(file, { throwIfNoEntry: false })) continue;
		const db = new Database(file, { readonly: true });
		try {
			const row = db.query<{ spent: number }, []>(sql).get();
			if (!row || !Number.isSafeInteger(row.spent) || row.spent < 0)
				throw Error("Invalid local spend");
			total += row.spent;
		} finally {
			db.close();
		}
	}
	return total;
}

export function localCeiling(policy: string) {
	const cap = Math.round(Number(policy) * 1e6);
	return /^\d+(?:\.\d{1,6})?$/.test(policy) && Number.isSafeInteger(cap)
		? cap
		: NaN;
}

// The same lock protects first-time schema creation, health reads and
// reservations. Never hold it during the provider request.
function locked<T>(dir: string, run: () => T) {
	const lock = new Database(join(dir, "budget-lock.sqlite"), { create: true });
	try {
		lock.exec("pragma busy_timeout=5000");
		return lock.transaction(run).immediate();
	} finally {
		lock.close();
	}
}

export function localSpend(dir: string) {
	if (!statSync(dir, { throwIfNoEntry: false })) return 0;
	return locked(dir, () => spent(dir));
}

export function openLedger(path: string, schema: string) {
	function open() {
		const db = new Database(path, { create: true, strict: true });
		try {
			db.exec(schema);
			return db;
		} catch (error) {
			db.close();
			throw error;
		}
	}
	return path === ":memory:" ? open() : locked(dirname(path), open);
}

export function withLocalBudget<T>(
	path: string,
	amount: number,
	commit: () => T,
	policy = process.env.RIFFLE_LOCAL_LIMIT_INR,
): T {
	if (policy === undefined || path === ":memory:") return commit();
	const cap = localCeiling(policy);
	if (!Number.isSafeInteger(cap) || !Number.isSafeInteger(amount) || amount < 1)
		throw Error("Invalid local budget");
	const dir = dirname(path);
	return locked(dir, () => {
		if (spent(dir) + amount > cap)
			throw new BudgetExhausted("Local budget exhausted");
		return commit();
	});
}
