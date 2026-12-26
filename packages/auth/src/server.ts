import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { maxPasswordLength, minPasswordLength, signUpSchema } from "./signup";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { tables, type Database } from "@riffle/db";
export function createAuth(
	db: Database,
	origin: string,
	secret: string,
	photos: {
		remove: (id: string) => Promise<void>;
		purge: (id: string) => Promise<void>;
	},
) {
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
		emailAndPassword: { enabled: true, minPasswordLength, maxPasswordLength },
		hooks: {
			before: createAuthMiddleware(async (ctx) => {
				if (
					(ctx.path === "/update-user" || ctx.path === "/sign-up/email") &&
					ctx.body?.image !== undefined
				) {
					throw new APIError("BAD_REQUEST", {
						message: "Use the profile photo uploader.",
					});
				}
				if (ctx.path !== "/sign-up/email") return;
				const parsed = signUpSchema.safeParse(ctx.body);
				if (!parsed.success) {
					throw new APIError("BAD_REQUEST", {
						code: "INVALID_SIGN_UP",
						message: "Enter a name, a valid email and matching passwords.",
					});
				}
				// Confirmation is request-only. Never pass it to user creation.
				delete ctx.body.confirmPassword;
				ctx.body.name = parsed.data.name;
			}),
		},
		session: { expiresIn: 604800, updateAge: 86400 },
		user: {
			deleteUser: {
				enabled: true,
				beforeDelete: (user) => photos.remove(user.id),
				afterDelete: (user) => photos.purge(user.id),
			},
		},
		advanced: { useSecureCookies: url.protocol === "https:" },
	});
}
