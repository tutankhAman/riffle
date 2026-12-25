import { expect, test } from "bun:test";
import { speechKey } from "@riffle/ai/speech";
import { connect, tables } from "@riffle/db";
import { Unavailable } from "@riffle/media/jobs";
import { eq } from "drizzle-orm";
import { resolveBookAudio } from "../src/bookAudio";

test("book audio follows the edition through uncited paragraphs, skips ornaments and respects withdrawal", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url, 1);
	const edition = "alices-adventures-in-wonderland-v1";
	const idea = edition + "-1";
	const read = (block?: number, segment?: number) =>
		resolveBookAudio(db, idea, block, segment);
	const where = eq(tables.manifests.editionId, edition);
	try {
		const cited = await read();
		expect(cited.block).toBe(2);
		expect(cited.clip.text).toStartWith("There was nothing");
		expect(cited.next).toEqual({ block: 2, segment: 1 });

		const beginning = await read(0);
		expect(beginning.clip.text).toStartWith("Alice was beginning");
		const another = await resolveBookAudio(db, edition + "-2", 0);
		expect(speechKey("bulbul", another.clip)).toBe(
			speechKey("bulbul", beginning.clip),
		);

		let page = await read(16);
		while (page.next?.block === 16) page = await read(16, page.next.segment);
		expect(page.next).toEqual({ block: 20, segment: 0 });
		expect((await read(20)).clip.text).toContain("curious feeling");

		const final = await read(795);
		expect(final.next?.block).toBe(795);
		const ending = await read(795, 1);
		expect(ending.clip.text).toEndWith("happy summer days.");
		expect(ending.next).toBeUndefined();
		for (const invalid of [-1, 0.5, 796, 2 ** 32])
			await expect(read(invalid)).rejects.toBeInstanceOf(Unavailable);
		await expect(read(0, 500)).rejects.toBeInstanceOf(Unavailable);
		await expect(resolveBookAudio(db, "unknown", 0)).rejects.toBeInstanceOf(
			Unavailable,
		);

		const [row] = await db.select().from(tables.manifests).where(where);
		if (!row) throw Error("Expected published edition");
		const { metadata } = row;
		try {
			for (const field of ["narrate", "distribute", "excerpt", "full"]) {
				const rights = { ...metadata.rights, [field]: false };
				await db
					.update(tables.manifests)
					.set({ metadata: { ...metadata, rights } })
					.where(where);
				await expect(read(0)).rejects.toBeInstanceOf(Unavailable);
			}
		} finally {
			await db.update(tables.manifests).set({ metadata }).where(where);
		}
		const filter = eq(tables.editions.id, edition);
		try {
			await db.update(tables.editions).set({ published: false }).where(filter);
			await expect(read(0)).rejects.toBeInstanceOf(Unavailable);
		} finally {
			await db.update(tables.editions).set({ published: true }).where(filter);
		}
	} finally {
		await db.$client.close();
	}
});
