import { expect, test } from "bun:test";
import { makePrepared } from "@riffle/core/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { Reader } from "./Reader";
import { Player } from "../narration/Player";

const story = {
	...makePrepared({
		id: "rain-v1-2",
		bookId: "rain",
		title: "The Rain",
		author: "Riffle",
		genre: "fiction",
		cover: "",
		access: "complete",
		chapter: "Chapter 2",
		number: 2,
		editionId: "rain-v1",
		blockCount: 1,
		bookSize: 2,
		weight: 30,
		totalWeight: 60,
	}),
	hook: "Who made it rain?",
	hookHi: "बारिश किसने कराई?",
	reveal: "The stage crew made it rain.",
	topic: "Stagecraft",
	passage: { en: ["The crew rolled peas across a sheet of tin."] },
};

test("a Hindi hook keeps the English answer distinct from credited source exposure", () => {
	const html = renderToStaticMarkup(
		<Reader story={story} hindi toggle={() => {}} />,
	);
	expect(html).toContain('<h1 lang="hi">' + story.hookHi + "</h1>");
	expect(html).toContain(story.reveal);
	expect(html).toContain("English original");
	expect(html).toContain('<section lang="en">');
	expect(html).toContain("The crew rolled peas across a sheet of tin.");
	expect(html.indexOf(story.reveal)).toBeLessThan(
		html.indexOf("data-paragraph"),
	);
	expect(html.match(/data-paragraph=/g)).toHaveLength(1);
	expect(html).toContain("#/source/rain-v1-2/1");
	expect(html).toContain("Narration unavailable");
	expect(html).not.toContain("<audio");
});
test("prepared hook has no sample audio or inactive listen control", () => {
	expect(renderToStaticMarkup(<Player story={story} layer="hook" />)).toBe("");
});
