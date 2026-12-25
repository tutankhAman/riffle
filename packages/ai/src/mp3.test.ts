import { expect, test } from "bun:test";
import { Buffer } from "node:buffer";
import { mp3 } from "./mp3";

test("Info length rejects a complete-frame prefix after an ID3 tag", async () => {
	const file = Bun.file(
		new URL("../../../apps/web/public/audio/bell-en-hook.mp3", import.meta.url),
	);
	const audio = Buffer.from(await file.arrayBuffer());
	expect(mp3(audio)).toBe(audio);
	// ID3 plus the Info frame and three complete audio frames.
	expect(() => mp3(audio.subarray(0, 697))).toThrow("Invalid speech audio");
});

function sample(marker: string, flags: number) {
	// MPEG-1 stereo, 128 kbps at 48 kHz. Four audio frames follow the index.
	const bytes = Buffer.alloc(384 * 5);
	for (let i = 0; i < bytes.length; i += 384)
		bytes.set([0xff, 0xfb, 0x94, 0], i);
	bytes.write(marker, 36);
	let offset = bytes.writeUInt32BE(flags, 40);
	if (flags & 1) offset = bytes.writeUInt32BE(4, offset);
	if (flags & 2) bytes.writeUInt32BE(bytes.length, offset);
	return bytes;
}

for (const marker of ["Xing", "Info"]) {
	test(marker + " verifies each declared length independently", () => {
		for (const flags of [1, 2, 3]) {
			const audio = sample(marker, flags);
			expect(mp3(audio)).toBe(audio);
			expect(() => mp3(audio.subarray(0, 384 * 4))).toThrow(
				"Invalid speech audio",
			);
		}
		const bytes = sample(marker, 3);
		bytes.writeUInt32BE(bytes.length + 1, 48);
		expect(() => mp3(bytes)).toThrow("Invalid speech audio");
		const frames = sample(marker, 3);
		frames.writeUInt32BE(5, 44);
		expect(() => mp3(frames)).toThrow("Invalid speech audio");
	});
}

test("a marker inside ordinary frame data does not declare a length", () => {
	const audio = sample("data", 0);
	audio.write("Xing", 120);
	audio.writeUInt32BE(3, 124);
	expect(mp3(audio)).toBe(audio);
});
