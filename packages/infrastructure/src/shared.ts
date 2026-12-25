export function validId(value: string) {
	return typeof value === "string" && /^[0-9a-f]{32}$/i.test(value);
}

export async function readBounded(
	stream: ReadableStream<Uint8Array>,
	limit: number,
) {
	const reader = stream.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > limit) {
				await reader.cancel();
				throw new Error("Response too large");
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	const output = new Uint8Array(size);
	let position = 0;
	for (const chunk of chunks) {
		output.set(chunk, position);
		position += chunk.byteLength;
	}
	return output;
}
