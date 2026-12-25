import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { tables, type Database } from "@riffle/db";
export function createAuth(db: Database, origin: string, secret: string) {
	const url = new URL(origin);
	if (
		url.origin !== origin ||
		(!["localhost", "127.0.0.1"].includes(url.hostname) &&
			url.protocol !== "https:")
	)
		throw new Error("Invalid public origin");
	if (secret.length < 32) throw new Error("Set a strong Better Auth secret");
	return betterAuth({
		baseURL: origin,
		secret,
		trustedOrigins: [origin],
		database: drizzleAdapter(db, {
			provider: "pg",
			schema: tables,
			transaction: true,
		}),
		emailAndPassword: { enabled: true, minPasswordLength: 12 },
		session: { expiresIn: 604800, updateAge: 86400 },
		user: { deleteUser: { enabled: true } },
		advanced: { useSecureCookies: url.protocol === "https:" },
	});
}
