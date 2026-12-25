import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { readBounded, validId } from "./shared";

export interface Store {
	get(key: string): Promise<Uint8Array | null>;
	put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
	remove(key: string): Promise<void>;
}

const limit = 64 * 1024 * 1024;
function validKey(key: string) {
	if (
		typeof key !== "string" ||
		!key.length ||
		key.length > 1024 ||
		key
			.split("/")
			.some((segment) => !/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(segment))
	) {
		throw new Error("Invalid object key");
	}
	return key;
}
function validateWrite(data: Uint8Array, type: string) {
	if (!(data instanceof Uint8Array) || data.byteLength > limit)
		throw new Error("Invalid object size");
	if (
		typeof type !== "string" ||
		type.length > 128 ||
		!/^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*(?:; ?charset=utf-8)?$/i.test(
			type,
		)
	)
		throw new Error("Invalid object type");
}
function hasCode(error: unknown, code: string) {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		error.code === code
	);
}

// Provider and filesystem errors can include account credentials, paths or object keys.
// Preserve only the absence signal and never chain these errors into public failures.
function objectFailure(operation: "read" | "removal"): never {
	throw new Error("Object " + operation + " failed");
}

export class LocalStore implements Store {
	#root: string;
	constructor(root: string) {
		if (!root.trim()) throw new Error("Invalid storage root");
		this.#root = resolve(root);
	}
	async #path(key: string) {
		validKey(key);
		await mkdir(this.#root, { recursive: true, mode: 0o700 });
		const info = await lstat(this.#root);
		if (
			!info.isDirectory() ||
			(info.mode & 0o077) !== 0 ||
			info.uid !== process.getuid?.()
		)
			throw new Error("Unsafe storage root");
		// Flat opaque names keep caller-controlled path components out of filesystem operations.
		return join(this.#root, createHash("sha256").update(key).digest("hex"));
	}
	async get(key: string) {
		try {
			const path = await this.#path(key);
			const file = await open(
				path,
				constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
			);
			try {
				const info = await file.stat();
				if (!info.isFile() || info.nlink > 1 || info.size > limit)
					throw new Error("Unsafe object");
				return new Uint8Array(await file.readFile());
			} finally {
				await file.close();
			}
		} catch (error) {
			if (hasCode(error, "ENOENT")) return null;
			objectFailure("read");
		}
	}
	async put(key: string, bytes: Uint8Array, contentType: string) {
		validateWrite(bytes, contentType);
		try {
			const path = await this.#path(key);
			const temp = join(this.#root, "." + randomUUID());
			const file = await open(temp, "wx", 0o600);
			try {
				try {
					await file.writeFile(bytes);
					await file.sync();
				} finally {
					await file.close();
				}
				await rename(temp, path);
			} catch (error) {
				await unlink(temp).catch(() => {});
				throw error;
			}
		} catch {
			throw new Error("Object write failed");
		}
	}
	async remove(key: string) {
		try {
			await unlink(await this.#path(key));
		} catch (error) {
			if (!hasCode(error, "ENOENT")) objectFailure("removal");
		}
	}
}

export type R2Options = {
	accountId: string;
	bucket: string;
	accessKeyId: string;
	secretAccessKey: string;
	prefix?: string;
};
interface ObjectClient {
	file(path: string): { stream(): ReadableStream<Uint8Array> };
	write(
		path: string,
		bytes: Uint8Array,
		options: { type: string },
	): Promise<number>;
	delete(path: string): Promise<void>;
}

export class R2Store implements Store {
	#client: ObjectClient;
	#prefix: string;
	constructor(options: R2Options, client?: ObjectClient) {
		const {
			accountId,
			bucket,
			accessKeyId,
			secretAccessKey,
			prefix = "private",
		} = options;
		if (
			!validId(accountId) ||
			!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
			!accessKeyId?.trim() ||
			!secretAccessKey?.trim()
		)
			throw new Error("Invalid object storage configuration");
		this.#prefix = validKey(prefix);
		try {
			this.#client =
				client ??
				new Bun.S3Client({
					endpoint: "https://" + accountId + ".r2.cloudflarestorage.com",
					bucket,
					accessKeyId,
					secretAccessKey,
					region: "auto",
				});
		} catch {
			throw new Error("Invalid object storage configuration");
		}
	}
	#path(key: string) {
		return validKey(this.#prefix + "/" + validKey(key));
	}
	async get(key: string) {
		const path = this.#path(key);
		try {
			return await readBounded(this.#client.file(path).stream(), limit);
		} catch (error) {
			if (hasCode(error, "NoSuchKey")) return null;
			objectFailure("read");
		}
	}
	async put(key: string, bytes: Uint8Array, contentType: string) {
		validateWrite(bytes, contentType);
		const path = this.#path(key);
		try {
			const size = await this.#client.write(path, bytes, { type: contentType });
			if (size !== bytes.byteLength) throw new Error("Partial object write");
		} catch {
			throw new Error("Object write failed");
		}
	}
	async remove(key: string) {
		const path = this.#path(key);
		try {
			await this.#client.delete(path);
		} catch (error) {
			if (!hasCode(error, "NoSuchKey")) objectFailure("removal");
		}
	}
}

export function narrationStore() {
	const env = process.env;
	if (env.RIFFLE_CLOUD !== "enabled") return new LocalStore(".riffle/media");
	if (!env.R2_PRIVATE_BUCKET || env.R2_PRIVATE_BUCKET === env.R2_PUBLIC_BUCKET)
		throw Error("Private media bucket required");
	return new R2Store({
		accountId: env.CLOUDFLARE_ACCOUNT_ID ?? "",
		bucket: env.R2_PRIVATE_BUCKET,
		accessKeyId: env.R2_ACCESS_KEY_ID ?? "",
		secretAccessKey: env.R2_SECRET_ACCESS_KEY ?? "",
		prefix: "narration",
	});
}
