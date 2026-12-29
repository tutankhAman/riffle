import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

// Count the actual entry and preload graph from the production shell,
// including dependencies of the opening and prepared modules.
const root = process.argv[2] ?? "apps/web/dist";
for (const file of new Bun.Glob("**/*.mp3").scanSync(join(root, "assets"))) {
	throw Error("Unexpected bundled recording " + file);
}
const html = readFileSync(join(root, "index.html"), "utf8");
const scripts = new Set(
	[...html.matchAll(/(?:href|src)="\/(assets\/[^"]+\.js)"/g)].map(
		(match) => match[1]!,
	),
);
for (const entry of ["opening", "prepared", "index"]) {
	if (![...scripts].some((file) => file.startsWith("assets/" + entry + "-")))
		throw Error("Missing startup module " + entry);
}
let bytes = 0;
for (const script of scripts) {
	const source = readFileSync(join(root, script));
	bytes += gzipSync(source).length;
	for (const dependency of source
		.toString()
		.matchAll(/(?:from\s*|import\s*)["']\.\/([^"']+\.js)["']/g)) {
		scripts.add("assets/" + dependency[1]);
	}
}
console.log(
	"Discover startup JS",
	bytes,
	"bytes gzip",
	scripts.size,
	"modules",
);
if (bytes > 130000) throw Error("Discover exceeds 130 KB compressed");
