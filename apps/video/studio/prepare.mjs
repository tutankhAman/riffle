import { execFileSync } from "node:child_process";
execFileSync("bun", ["../../../scripts/catalog-sync.ts"], { stdio: "inherit" });
import { copyFileSync as copy } from "node:fs";
const web = "../../web/";
for (const name of ["money", "bell", "tide", "station", "crow"])
	copy(web + "public/" + name + ".svg", "public/" + name + ".svg");
copy("../assets/riffle-icon.svg", "public/riffle.svg");
for (const [font, style] of [
	["dm-sans", "normal"],
	["newsreader", "normal"],
])
	copy(
		web +
			"node_modules/@fontsource-variable/" +
			font +
			"/files/" +
			font +
			"-latin-wght-" +
			style +
			".woff2",
		"public/" + font + "-" + style + ".woff2",
	);

copy("../assets/sarvam-wordmark-black.svg", "public/sarvam.svg");

import { readFileSync, writeFileSync } from "node:fs";
const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const intros = read("../../api/src/openings/classics.json");
const catalog = [
	["philosophy", "meditations", "Read the reflection"],
	["fiction", "the-great-gatsby", "Follow the story"],
	["mystery", "the-adventures-of-sherlock-holmes", "Follow the clue"],
	["romance", "pride-and-prejudice", "Read the scene"],
	["philosophy", "the-prince", "Read the argument"],
	["romance", "jane-eyre", "Read the scene"],
	["philosophy", "beyond-good-and-evil", "Read the argument"],
].map(([genre, book, action]) => {
	const edition = read(
		"../../../.catalog-cache/" + genre + "/" + book + "/edition.json",
	);
	const { title, author, id } = edition;
	const { hook, reveal, prompt, answer, topic, block } = edition.ideas[0];
	const { chapter, text } = edition.blocks[block];
	for (const [dir, ext] of [
		["prints", "webp"],
		["covers", "jpg"],
	])
		copy(
			web + "src/feed/" + dir + "/" + book + "." + ext,
			"public/" + book + "." + ext,
		);
	return {
		title,
		author,
		book,
		action,
		setup: intros[id][0],
		hook,
		reveal,
		prompt,
		answer,
		topic,
		chapter,
		text,
	};
});
writeFileSync("src/classics.json", JSON.stringify(catalog, null, "\t") + "\n");
copy("../assets/riffle-banner.png", "public/banner.png");
import { readdirSync } from "node:fs";
for (const file of readdirSync("../assets/preview"))
	if (file.endsWith(".jpg"))
		copy("../assets/preview/" + file, "public/" + file);
writeFileSync(
	"src/ending.json",
	JSON.stringify(
		read(
			"../../../.catalog-cache/fiction/the-great-gatsby/edition.json",
		).blocks.at(-1).text,
	) + "\n",
);
