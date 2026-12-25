import { Buffer } from "node:buffer";

// Xing/Info follows the first frame's header and channel side information.
// The frame count excludes the index frame. The byte count includes it,
// but excludes any preceding ID3 tag.
function matchesIndex(first: Buffer, frames: number, size: number): boolean {
	const header = first.readUInt32BE(0);
	const mono = ((header >>> 6) & 3) === 3;
	const mpeg1 = ((header >>> 19) & 3) === 3;
	const side = mpeg1 ? (mono ? 17 : 32) : mono ? 9 : 17;
	let offset = 4 + side;
	const indexed = () => {
		const tag = first.toString("latin1", offset, offset + 4);
		return tag === "Xing" || tag === "Info";
	};
	if (!indexed()) {
		// Some encoders place the index after an additional two-byte CRC.
		if (header & 0x10000) return true;
		offset += 2;
		if (!indexed()) return true;
	}
	offset += 4;
	if (offset + 4 > first.length) return false;
	const flags = first.readUInt32BE(offset);
	offset += 4;
	for (const [flag, expected] of [
		[1, frames - 1],
		[2, size],
	] as const) {
		if (!(flags & flag)) continue;
		if (offset + 4 > first.length || first.readUInt32BE(offset) !== expected)
			return false;
		offset += 4;
	}
	return true;
}

// Walk MPEG Layer III frames before accepting a chunked response. A header
// alone also appears on partial provider responses interrupted mid-frame.
const v1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const v2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
export function mp3(bytes: Buffer): Buffer {
	const invalid = new Error("Invalid speech audio");
	let offset = 0;
	if (bytes.toString("ascii", 0, 3) === "ID3") {
		if (bytes.length < 10) throw invalid;
		for (const byte of bytes.subarray(6, 10)) {
			if (byte >= 128) throw invalid;
			offset = offset * 128 + byte;
		}
		offset += 10;
	}
	const start = offset;
	let firstEnd = start;
	let frames = 0;
	while (offset + 4 <= bytes.length) {
		const header = bytes.readUInt32BE(offset);
		const version = (header >>> 19) & 3;
		if (header >>> 21 !== 2047 || version === 1 || ((header >>> 17) & 3) !== 1)
			throw invalid;
		const rate = [44100, 48000, 32000][(header >>> 10) & 3];
		const bitrate = (version === 3 ? v1 : v2)[(header >>> 12) & 15];
		if (!rate || !bitrate) throw invalid;
		const hz = rate / (version === 3 ? 1 : version === 2 ? 2 : 4);
		offset +=
			Math.floor(((version === 3 ? 144000 : 72000) * bitrate) / hz) +
			((header >>> 9) & 1);
		if (frames === 0) firstEnd = offset;
		frames++;
	}
	if (offset !== bytes.length || frames < 4) throw invalid;
	if (!matchesIndex(bytes.subarray(start, firstEnd), frames, offset - start))
		throw invalid;
	return bytes;
}
