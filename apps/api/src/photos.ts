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
	if (env.NODE_ENV === "production" || env.RIFFLE_CLOUD === "enabled")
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

export function profilePhotos(db: Database, store = photoStore()) {
	const { user } = tables;
	const key = (id: string) => id + "/avatar.jpg";
	async function change(id: string, bytes?: Uint8Array) {
		// Serialize replacement and removal against the owner, with one fixed object per account.
		return db.transaction(async (tx) => {
			const [row] = await tx
				.select({ image: user.image })
				.from(user)
				.where(eq(user.id, id))
				.for("update");
			if (!row) throw Error("Missing account");
			if (!bytes && !row.image) return null;
			const image = bytes ? "/v1/me/photo?v=" + crypto.randomUUID() : null;
			if (bytes) await store.put(key(id), bytes, "image/jpeg");
			else await store.remove(key(id));
			await tx.update(user).set({ image }).where(eq(user.id, id));
			return image;
		});
	}
	return {
		remove: (id: string) => change(id),
		async handle(id: string, request: Request) {
			if (request.method === "GET") {
				const [row] = await db
					.select({ image: user.image })
					.from(user)
					.where(eq(user.id, id));
				const url = new URL(request.url);
				if (!row?.image || row.image !== url.pathname + url.search)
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
				return Response.json({ image: await change(id) });
			if (request.method !== "PUT") return new Response(null, { status: 405 });
			if (request.headers.get("content-type") !== "image/jpeg")
				return new Response(null, { status: 415 });
			const bytes = normalize(await request.bytes());
			if (!bytes) return new Response(null, { status: 400 });
			return Response.json({ image: await change(id, bytes) });
		},
	};
}
