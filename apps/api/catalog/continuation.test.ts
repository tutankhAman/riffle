import { expect, test } from "bun:test";
import { connect } from "@riffle/db";
import { loadCatalog } from "@riffle/db/prepared";
import positions from "../../../.catalog-cache/continuations.json" with {
	type: "json",
};
import { directoryRoutes } from "../src/directory";
import { continuationPosition } from "../src/openings/continuation";

test("only the requested card gets the exact next text from its published edition", async () => {
	const url = process.env.DATABASE_URL;
	if (!url || !new URL(url).pathname.endsWith("_test"))
		throw Error("Use isolated _test database");
	const db = connect(url);
	const routes = directoryRoutes(db);
	try {
		let checked = 0;
		for (const edition of await loadCatalog()) {
			const endpoint = "http://localhost/v1/editions/" + edition.id + "/text";
			for (const { id } of edition.ideas) {
				const response = await routes.handle(
					new Request(endpoint + "?after=" + id),
				);
				expect(response.status).toBe(200);
				const cards = (await response.json()) as {
					id: string;
					setup: string;
					hook: string;
					continuation?: {
						start: { block: number; offset: number };
						paragraphs: string[];
						next: number | null;
					};
				}[];
				const excerpts = cards.filter((card) => card.continuation);
				expect(excerpts.map((row) => row.id)).toEqual([id]);
				const { block, offset } = continuationPosition(id)!;
				const { paragraphs, next, start } = excerpts[0]!.continuation!;
				expect(
					edition.blocks
						.slice(start.block, block + 1)
						.map((row, i) =>
							start.block + i === block ? row.text.slice(0, offset) : row.text,
						)
						.join(" ")
						.slice(start.offset),
				).toBe(excerpts[0]!.setup + " " + excerpts[0]!.hook + " ");
				const end = next ?? edition.blocks.length;
				expect(paragraphs).toEqual(
					edition.blocks
						.slice(block, end)
						.map((row, i) => row.text.slice(i ? 0 : offset)),
				);
				checked++;
			}
		}
		expect(checked).toBe(Object.keys(positions).length);
	} finally {
		await db.$client.close();
	}
}, 45000);
