import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Clip, speechKey } from "@riffle/ai/speech";
import { connect } from "@riffle/db";
import { editorialCopy, opening } from "@riffle/db/editorial";
import { LocalStore } from "@riffle/infrastructure";
import { catalogClips, resolveClip } from "@riffle/media/jobs";
import { release } from "@riffle/media/release";
import positions from "../../../.catalog-cache/continuations.json" with {
	type: "json",
};
import { audioRoutes } from "../src/audio";

// Distinguishable structural fixtures catch cross-card and cross-language swaps.
// No real audio, production storage or provider credentials enter this test.
function fixture(clip: Clip) {
	const bytes = new Uint8Array(144 * 6);
	for (let offset = 0; offset < bytes.length; offset += 144)
		bytes.set([255, 243, 100, 196], offset);
	bytes.set(new TextEncoder().encode(`${clip.idea}/${clip.locale}`), 32);
	return bytes;
}
test("all reviewed variants survive a batch restart and reach only their release URLs", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const dir = await mkdtemp(join(tmpdir(), "riffle-rehearsal-"));
	const db = connect(url);
	try {
		const catalog = () => catalogClips(db);
		const clips = await catalog();
		expect(clips).toHaveLength(Object.keys(positions).length * 2);
		for (const clip of clips) {
			const edit = editorialCopy(clip.idea);
			const expected = clip.locale === "en" ? edit?.hook : edit?.hookHi;
			if (clip.locale === "en") {
				expect(clip.text.startsWith(opening(clip.idea) + " ")).toBe(true);
				if (expected)
					expect(clip.text).toBe(opening(clip.idea) + " " + expected);
			} else if (expected) expect(clip.text).toBe(expected);
		}
		expect(new Set(clips.map((c) => c.idea)).size).toBe(
			Object.keys(positions).length,
		);
		const origin = "http://127.0.0.1:4175";
		const read = (clip: Clip) =>
			new Request(origin + "/v1/audio/" + clip.idea + "/" + clip.locale);
		const store = new LocalStore(dir);
		const { hash, missing } = await release(store, catalog, {
			kind: "preview",
		});
		expect(missing).toBe(clips.length);
		const generated = new Set<string>();
		const batch = {
			kind: "generate" as const,
			hash,
			approved: async (clip: Clip) => {
				const current = await resolveClip(db, clip.idea, clip.locale);
				return speechKey("bulbul", current.clip) === speechKey("bulbul", clip);
			},
			synthesize: async (clip: Clip) => {
				const key = speechKey("bulbul", clip);
				if (generated.has(key)) throw Error("Duplicate synthesis");
				generated.add(key);
				return fixture(clip);
			},
		};
		const first = await release(store, catalog, { ...batch, limit: 37 });
		expect(first.generated).toBe(37);
		expect(first.missing).toBe(clips.length - 37);
		const reopened = new LocalStore(dir);
		expect((await release(reopened, catalog, batch)).generated).toBe(
			clips.length - 37,
		);
		expect(generated.size).toBe(clips.length);
		const preview = await release(reopened, catalog, { kind: "preview" });
		expect(preview.missing).toBe(0);
		if (!preview.reviewHash) throw Error("Missing review digest");
		const sample = clips[0]!;
		const api = audioRoutes(db, origin, reopened, false, async () => {
			throw Error("Disabled");
		});
		expect((await api.handle(read(sample))).status).toBe(404);
		const activated = await release(reopened, catalog, {
			kind: "activate",
			hash,
			reviewHash: preview.reviewHash,
		});
		expect(activated.active).toBe(true);
		expect((await release(reopened, catalog, batch)).generated).toBe(0);
		for (const clip of clips) {
			const response = await api.handle(read(clip));
			expect(response.status).toBe(200);
			expect(response.headers.get("content-type")).toBe("audio/mpeg");
			expect(response.headers.get("cache-control")).toBe("private, no-store");
			expect(await response.bytes()).toEqual(fixture(clip));
		}
		const post = new Request(read(sample), {
			method: "POST",
			headers: { origin },
		});
		expect((await api.handle(post)).status).toBe(503);
		await reopened.remove(speechKey("bulbul", sample));
		expect((await api.handle(read(sample))).status).toBe(404);
	} finally {
		await db.$client.close();
		await rm(dir, { recursive: true, force: true });
	}
}, 45000);
