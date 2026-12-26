import { Database } from "bun:sqlite";
import { statSync } from "node:fs";
import { dirname, join } from "node:path";

export class BudgetExhausted extends Error {}

const ledgers = {
	"105b": "select coalesce(sum(amount),0) spent from calls",
	prism: "select coalesce(sum(amount),0) spent from prism_calls",
	bulbul: "select coalesce(sum(micro_inr),0) spent from attempts",
};

// Read the original ledgers, including pre-cap charges and outstanding
// reservations. Settlement can only reduce a reservation.
export function localSpend(dir: string) {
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

// Serialize the check and the durable per-service insert across API/CLI
// processes. Never hold this lock during the provider request.
export function withLocalBudget<T>(
	path: string,
	amount: number,
	commit: () => T,
	policy = process.env.RIFFLE_LOCAL_LIMIT_INR,
): T {
	if (policy === undefined || path === ":memory:") return commit();
	const cap = Math.round(Number(policy) * 1e6);
	if (
		!/^\d+(?:\.\d{1,6})?$/.test(policy) ||
		!Number.isSafeInteger(cap) ||
		!Number.isSafeInteger(amount) ||
		amount < 1
	)
		throw Error("Invalid local budget");
	const dir = dirname(path);
	const lock = new Database(join(dir, "budget-lock.sqlite"), { create: true });
	try {
		lock.exec("pragma busy_timeout=5000");
		return lock
			.transaction(() => {
				if (localSpend(dir) + amount > cap)
					throw new BudgetExhausted("Local budget exhausted");
				return commit();
			})
			.immediate();
	} finally {
		lock.close();
	}
}
