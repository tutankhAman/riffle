import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import * as tables from "./schema";
export { tables };
export function connect(url: string, max = 6) {
	const parsed = new URL(url);
	if (!["postgres:", "postgresql:"].includes(parsed.protocol))
		throw new Error("Expected PostgreSQL");
	const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
	if (
		!local &&
		!["require", "verify-full"].includes(
			parsed.searchParams.get("sslmode") ?? "",
		)
	)
		throw new Error("Remote database requires TLS");
	return drizzle(
		new SQL(url, { max, idleTimeout: 30, connectionTimeout: 10 }),
		{ schema: tables },
	);
}
export type Database = ReturnType<typeof connect>;
