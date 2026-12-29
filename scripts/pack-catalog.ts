import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";

const source = process.argv[2];
if (!source) throw Error("Pass the directory of the reviewed catalog");
const root = resolve(source);
const paths = [
	...new Bun.Glob("**/*").scanSync({ cwd: root, onlyFiles: true }),
].sort();
const files: Record<string, string> = {};
for (const path of paths) {
	if (
		!/^(continuations|editorial|related|retired)\.json$|^[a-z0-9-]+\/[a-z0-9-]+\/(analysis\.md|edition\.json)$/.test(
			path,
		)
	)
		throw Error("Unexpected catalog file: " + path);
	const content = await Bun.file(resolve(root, path)).text();
	if (path.endsWith(".json")) JSON.parse(content);
	files[path] = content;
}
for (const name of ["continuations", "editorial", "related", "retired"])
	if (!files[name + ".json"]) throw Error("Missing " + name);
const editions = paths.filter((p) => p.endsWith("/edition.json"));
if (
	!editions.length ||
	editions.some((p) => !files[p.replace("edition.json", "analysis.md")])
)
	throw Error("Incomplete catalog");
const archive = Bun.gzipSync(JSON.stringify(files));
const digest = new Bun.CryptoHasher("sha256").update(archive).digest("hex");
await mkdir(".riffle/releases", { recursive: true });
await Bun.write(".riffle/releases/" + digest + ".json.gz", archive);
console.log(digest);
