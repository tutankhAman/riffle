import { username, validUsername } from "@riffle/core/username";
import { tables, type Database } from "@riffle/db";
import { LocalStore, R2Store, type Store } from "@riffle/infrastructure";
import { eq } from "drizzle-orm";
import { decode, encode } from "jpeg-js";
import { scoped } from "./cloud";

function photoStore(): Store {
	// Use the same private R2 namespace via the deployed Worker or Bun's S3 client.
	const env = process.env;
	if (env.GATEWAY_KEY && !env.CI) return scoped("private/profiles/");
	if (
		env.RIFFLE_CLOUD === "enabled" &&
		env.R2_PRIVATE_BUCKET &&
		env.R2_PRIVATE_BUCKET !== env.R2_PUBLIC_BUCKET
	)
		return new R2Store({
			accountId: env.CLOUDFLARE_ACCOUNT_ID ?? "",
			bucket: env.R2_PRIVATE_BUCKET,
			accessKeyId: env.R2_ACCESS_KEY_ID ?? "",
			secretAccessKey: env.R2_SECRET_ACCESS_KEY ?? "",
			prefix: "private/profiles",
		});
	const rehearsal =
		env.RIFFLE_REHEARSAL === "true" &&
		env.RIFFLE_CLOUD === "disabled" &&
		env.PUBLIC_ORIGIN === "http://127.0.0.1:4280";
	if (
		(env.NODE_ENV === "production" && !rehearsal) ||
		env.RIFFLE_CLOUD === "enabled"
	)
		throw Error("Private photo storage unavailable");
	return new LocalStore(".riffle/profiles");
}

function normalize(bytes: Uint8Array) {
	if (!bytes.length || bytes.length > 256 * 1024) return;
	try {
		const { width, height, data } = decode(bytes, {
			maxResolutionInMP: 0.15,
			maxMemoryUsageInMB: 12,
			tolerantDecoding: false,
		});
		if (width !== 384 || height !== 384) return;
		// Only persist pixels. Never store uploaded names, metadata or trailing bytes.
		return encode({ width, height, data }, 88).data;
	} catch {
		return;
	}
}

class UsernameTaken extends Error {}
class UsernameRequired extends Error {}

export function profilePhotos(db: Database, store = photoStore()) {
	const { user } = tables;
	const key = (id: string) => id + "/avatar.jpg";
	async function write(id: string, bytes: Uint8Array | null) {
		if (bytes) await store.put(key(id), bytes, "image/jpeg");
		else await store.remove(key(id));
	}
	async function change(
		id: string,
		bytes: Uint8Array | null | undefined,
		name?: string,
		handle?: string,
		discoverable?: boolean,
	) {
		const image = bytes ? "/v1/me/photo?v=" + crypto.randomUUID() : null;
		let previous:
			| { image: string | null; bytes: Uint8Array | null }
			| undefined;
		try {
			return await db.transaction(async (tx) => {
				const [row] = await tx
					.select({ image: user.image })
					.from(user)
					.where(eq(user.id, id))
					.for("update");
				if (!row) throw Error("Missing account");
				if (discoverable !== undefined && !handle) {
					const profiles = tables.friendProfiles;
					const [existing] = await tx
						.update(profiles)
						.set({ discoverable })
						.where(eq(profiles.userId, id))
						.returning({ id: profiles.id });
					if (!existing) throw new UsernameRequired();
				}
				if (handle) {
					const profiles = tables.friendProfiles;
					try {
						await tx
							.insert(profiles)
							.values({
								userId: id,
								handle,
								discoverable: discoverable ?? false,
							})
							.onConflictDoUpdate({
								target: profiles.userId,
								set: { handle, discoverable },
							});
					} catch (error) {
						const cause =
							error instanceof Error ? (error.cause ?? error) : error;
						if (
							cause &&
							typeof cause === "object" &&
							"errno" in cause &&
							cause.errno === "23505"
						)
							throw new UsernameTaken();
						throw error;
					}
				}
				if (bytes === undefined) {
					if (name) await tx.update(user).set({ name }).where(eq(user.id, id));
					return row.image;
				}
				if (!bytes && !row.image && !name) return null;
				await tx.update(user).set({ image, name }).where(eq(user.id, id));
				if (!bytes && !row.image) return null;
				previous = {
					image: row.image,
					bytes: row.image ? await store.get(key(id)) : null,
				};
				await write(id, bytes);
				return image;
			});
		} catch (error) {
			// A remote write may have succeeded even if the SQL commit or its
			// acknowledgement failed. Never undo a newer committed version.
			const prior = previous;
			if (prior)
				await db.transaction(async (tx) => {
					const [row] = await tx
						.select({ image: user.image })
						.from(user)
						.where(eq(user.id, id))
						.for("update");
					if (row && row.image === prior.image) await write(id, prior.bytes);
				});
			throw error;
		}
	}
	return {
		remove: async (id: string) => {
			await change(id, null);
		},
		// Deleting the user waits for every in-flight photo row lock. After
		// that point no upload can pass the owner check.
		purge: (id: string) => store.remove(key(id)),
		async edit(id: string, request: Request) {
			if (request.headers.get("x-riffle-owner") !== id)
				return new Response(null, { status: 403 });
			const form = await request.formData().catch(() => null);
			const value = form?.get("name");
			const name = typeof value === "string" ? value.trim() : undefined;
			const photo = form?.get("photo");
			if (
				!form ||
				(value !== null && (!name || name.length > 80 || /[\r\n]/.test(name)))
			)
				return new Response(null, { status: 400 });
			const raw = form.get("handle");
			const handle = typeof raw === "string" ? username(raw) : undefined;
			if (raw !== null && (!handle || !validUsername.test(handle)))
				return new Response(null, { status: 400 });
			const visible = form.get("discoverable");
			if (visible !== null && visible !== "true" && visible !== "false")
				return new Response(null, { status: 400 });
			const discoverable = visible === null ? undefined : visible === "true";
			let bytes: Uint8Array | null | undefined;
			if (photo === "remove") bytes = null;
			else if (photo !== null) {
				if (
					!(photo instanceof File) ||
					photo.type !== "image/jpeg" ||
					photo.size > 256 * 1024
				)
					return new Response(null, { status: 400 });
				bytes = normalize(new Uint8Array(await photo.arrayBuffer()));
				if (!bytes) return new Response(null, { status: 400 });
			} else if (!name && !handle && discoverable === undefined)
				return new Response(null, { status: 400 });
			try {
				const image = await change(id, bytes, name, handle, discoverable);
				return Response.json({ image, handle });
			} catch (error) {
				if (error instanceof UsernameRequired)
					return Response.json({ error: "username_required" }, { status: 400 });
				if (error instanceof UsernameTaken)
					return Response.json({ error: "username_taken" }, { status: 409 });
				throw error;
			}
		},
		async handle(id: string, request: Request) {
			if (request.method === "GET") {
				const [row] = await db
					.select({ image: user.image })
					.from(user)
					.where(eq(user.id, id));
				const url = new URL(request.url);
				// Hosting rewrites can add routing parameters. Only the version
				// identifies the signed-in reader's current photo.
				const versions = url.searchParams.getAll("v");
				if (
					versions.length !== 1 ||
					row?.image !== url.pathname + "?v=" + versions[0]
				)
					return new Response(null, { status: 404 });
				const bytes = await store.get(key(id));
				if (!bytes) return new Response(null, { status: 404 });
				return new Response(new Uint8Array(bytes), {
					headers: {
						"Content-Type": "image/jpeg",
						"Cache-Control": "private, no-store",
						"X-Content-Type-Options": "nosniff",
					},
				});
			}
			if (request.headers.get("x-riffle-owner") !== id)
				return new Response(null, { status: 403 });
			if (request.method === "DELETE")
				return Response.json({ image: await change(id, null) });
			if (request.method !== "PUT") return new Response(null, { status: 405 });
			if (request.headers.get("content-type") !== "image/jpeg")
				return new Response(null, { status: 415 });
			const bytes = normalize(await request.bytes());
			if (!bytes) return new Response(null, { status: 400 });
			return Response.json({ image: await change(id, bytes) });
		},
	};
}
