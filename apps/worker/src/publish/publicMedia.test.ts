import { expect, test } from "bun:test";
import { digest, storePublic } from "./publicMedia";

test("rejects private paths, mismatched hashes and invalid sizes before connecting", async () => {
	const bytes = new Uint8Array([1, 2, 3]);
	for (const [key, body] of [
		[`private/${digest(bytes)}.jpg`, bytes],
		[`art/${"0".repeat(64)}.webp`, bytes],
		[`public-audio/questions/../clip-${digest(bytes)}.mp3`, bytes],
		...[new Uint8Array(), new Uint8Array(5000001)].map(
			(b) => [`art/${digest(b)}.jpg`, b] as const,
		),
	] as const) {
		await expect(storePublic(key, body)).rejects.toThrow(
			"Invalid public media key or size",
		);
	}
});
