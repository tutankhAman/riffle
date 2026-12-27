import { Ledger } from "@riffle/ai/budget";
import { translateCopy, type Copy } from "@riffle/ai/translation";
import type { NarrationLocale } from "@riffle/core/languages";
import { tables, type Database } from "@riffle/db";
import { eq } from "drizzle-orm";
import { cloud, usage } from "./cloud";
type Owner = { book: string } | { edition: string };
const pending = new Map<string, Promise<Copy>>();
export async function translate(
	db: Database,
	owner: Owner,
	source: Copy,
	target: NarrationLocale,
	previous?: string,
) {
	const key = new Bun.CryptoHasher("sha256")
		.update(
			JSON.stringify([
				previous === undefined
					? "v1"
					: [target === "hi" ? "reader-hi-v3" : "reader-prose-v1", previous],
				owner,
				source,
				target,
			]),
		)
		.digest("hex");
	const table = tables.translations;
	async function read() {
		return (
			await db
				.select({ content: table.content })
				.from(table)
				.where(eq(table.key, key))
		)[0]?.content;
	}
	async function load() {
		const cached = await read();
		if (cached) return cached;
		if (process.env.CI || !process.env.SARVAM_API_KEY)
			throw Error("Translation disabled");
		const ledger = cloud
			? new Ledger(":memory:", 5)
			: new Ledger(
					".riffle/105b.sqlite",
					Number(process.env.RIFFLE_105B_LIMIT_INR),
				);
		try {
			const content = await translateCopy(
				source,
				target,
				key,
				ledger,
				process.env.SARVAM_API_KEY,
				cloud ? (n) => usage(db, "105b", n) : undefined,
				fetch,
				previous,
			);
			const [saved] = await db
				.insert(table)
				.values({ ...owner, key, content })
				.onConflictDoNothing()
				.returning();
			const canonical = saved?.content ?? (await read());
			if (!canonical) throw Error("Translation expired");
			return canonical;
		} finally {
			ledger.close();
		}
	}
	const existing = pending.get(key);
	if (existing) return existing;
	if (pending.size >= 24) throw Error("Translation busy");
	const work = load().finally(() => pending.delete(key));
	pending.set(key, work);
	return work;
}
