import type { Database } from "@riffle/db";
import { sql } from "drizzle-orm";

// Website releases can precede migration 0018. A fresh token per request
// disables reuse until the revision table is present. Retry outside the
// failed transaction, and never treat another SQL error as a cache miss.
const retryAt = new WeakMap<object, number>();
export async function withRevision<T>(
	db: object,
	run: (available: boolean) => Promise<T>,
) {
	if ((retryAt.get(db) ?? 0) > Date.now()) return run(false);
	try {
		return await run(true);
	} catch (error) {
		const cause =
			error instanceof Error && error.cause instanceof Error
				? error.cause
				: error;
		if (
			!(
				cause instanceof Error &&
				"errno" in cause &&
				cause.errno === "42P01" &&
				cause.message.includes("catalog_revision")
			)
		)
			throw error;
		retryAt.set(db, Date.now() + 60000);
		return run(false);
	}
}

// Publication and rights changes rotate this token in their own transaction.
// Only public metadata is shared. Hydration still checks each idea live.
export async function revision(db: Pick<Database, "execute">) {
	return withRevision(db, async (available) => {
		if (!available) return crypto.randomUUID();
		const [row] = await db.execute<{ revision: string }>(
			sql`select revision from catalog_revision`,
		);
		if (!row?.revision) throw Error("Missing catalog revision");
		return row.revision;
	});
}

export function latest<T>() {
	let cached: { version: string; value: Promise<T> } | undefined;
	return (version: string, load: () => Promise<T>) => {
		if (cached?.version === version) return cached.value;
		const value = load().catch((error) => {
			if (cached?.value === value) cached = undefined;
			throw error;
		});
		cached = { version, value };
		return value;
	};
}
