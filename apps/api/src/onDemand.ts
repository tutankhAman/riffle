import { Buffer } from "node:buffer";
import { mp3 } from "@riffle/ai/speech";
import type { Store } from "@riffle/infrastructure";
import { Unavailable } from "@riffle/media/jobs";

const headers = {
	"content-type": "audio/mpeg",
	"cache-control": "private, no-store",
	"x-content-type-options": "nosniff",
};
const maxBytes = 8 * 1024 * 1024;
type Allowed = () => Promise<boolean>;
type Generate = () => Promise<Response>;

// The API owns an already-billed provider request. Disconnecting one player
// detaches its stream without losing the recording for the next listener.
async function begin(
	store: Store,
	key: string,
	allowed: Allowed,
	generate: Generate,
) {
	const cached = await store.get(key);
	if (!(await allowed())) throw new Unavailable();
	if (cached) return { complete: Promise.resolve(mp3(Buffer.from(cached))) };
	const upstream = await generate();
	if (
		upstream.status !== 200 ||
		!upstream.body ||
		upstream.headers.has("content-range") ||
		!/^audio\/(mpeg|mp3)(;|$)/i.test(upstream.headers.get("content-type") ?? "")
	) {
		await upstream.body?.cancel();
		throw Error("Speech unavailable");
	}
	const reader = upstream.body.getReader();
	let listener: ReadableStreamDefaultController<Uint8Array> | undefined;
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			listener = controller;
		},
		cancel() {
			listener = undefined;
		},
	});
	async function copy() {
		const chunks: Uint8Array[] = [];
		let size = 0;
		try {
			while (true) {
				const part = await reader.read();
				if (part.done) break;
				size += part.value.byteLength;
				if (size > maxBytes) throw Error("Audio too large");
				chunks.push(part.value);
				listener?.enqueue(part.value.slice());
			}
			const length = upstream.headers.get("content-length");
			if (length !== null && Number(length) !== size)
				throw Error("Incomplete audio");
			const bytes = mp3(Buffer.concat(chunks));
			if (!(await allowed())) throw new Unavailable();
			await store.put(key, bytes, headers["content-type"]);
			try {
				if (!(await allowed())) throw new Unavailable();
			} catch (error) {
				await store.remove(key);
				throw error;
			}
			listener?.close();
			return bytes;
		} catch (error) {
			listener?.error(Error("Audio interrupted"));
			await reader.cancel().catch(() => {});
			throw error;
		}
	}
	return { stream, complete: copy() };
}

export function narrationCache(store: Store) {
	const pending = new Map<string, ReturnType<typeof begin>>();
	return async (key: string, allowed: Allowed, generate: Generate) => {
		const existing = pending.get(key);
		if (existing) {
			const bytes = await (await existing).complete;
			if (!(await allowed())) throw new Unavailable();
			return new Response(bytes.slice(), { headers });
		}
		if (pending.size >= 32) throw Error("Narration busy");
		const started = begin(store, key, allowed, generate);
		pending.set(key, started);
		const clear = () => {
			pending.delete(key);
		};
		void started.then((result) => result.complete).then(clear, clear);
		const result = await started;
		return new Response(
			"stream" in result
				? result.stream
				: new Uint8Array(await result.complete),
			{ headers },
		);
	};
}
