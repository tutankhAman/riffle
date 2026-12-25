import { SaxesParser } from "saxes";
import { Unzip, UnzipInflate } from "fflate";
import { posix } from "node:path";

function archiveName(name: string) {
	if (
		!name ||
		name.length > 1024 ||
		/[\p{Cc}\\:]/u.test(name) ||
		name.split("/").some((part) => !part || part === "." || part === "..")
	)
		throw Error("Invalid archive path");
	return name.normalize("NFC");
}
function resolve(base: string, href: string) {
	const decoded = decodeURIComponent(href);
	if (!decoded || decoded.startsWith("/") || /[?#]/.test(decoded))
		throw Error("Invalid EPUB reference");
	return archiveName(posix.join(posix.dirname(base), decoded));
}
function unpack(bytes: Uint8Array) {
	const files = new Map<string, string>();
	const seen = new Set<string>();
	let total = 0;
	const stream = new Unzip((file) => {
		const name = archiveName(file.name.replace(/\/$/, ""));
		if (seen.size >= 2000 || seen.has(name))
			throw Error("Duplicate or excessive archive entries");
		seen.add(name);
		if (
			file.name.endsWith("/") ||
			!/\.(xml|opf|x?html?)$|^mimetype$/i.test(name)
		)
			return;
		const decoder = new TextDecoder("utf8", { fatal: true });
		let content = "";
		file.ondata = (error, chunk, final) => {
			if (error) throw error;
			total += chunk.length;
			if (total > 24 * 1024 * 1024) throw Error("EPUB too large");
			content += decoder.decode(chunk, { stream: !final });
			if (final) files.set(name, content);
		};
		file.start();
	});
	stream.register(UnzipInflate);
	for (let i = 0; i < bytes.length; i += 4096)
		stream.push(bytes.subarray(i, i + 4096), i + 4096 >= bytes.length);
	if (files.get("mimetype") !== "application/epub+zip")
		throw Error("Invalid EPUB");
	return files;
}

type Open = (
	name: string,
	attrs: Record<string, string>,
	path: string[],
) => void;
function xml(
	text: string | undefined,
	root: string,
	open: Open,
	close = (_name: string) => {},
	write = (_text: string) => {},
) {
	if (!text) throw Error("Missing EPUB resource");
	const parser = new SaxesParser();
	const path: string[] = [];
	let nodes = 0;
	parser.on("doctype", (d) => {
		if (d.includes("[")) throw Error("Internal DTD unsupported");
	});
	parser.on("opentag", (tag) => {
		const name = tag.name.slice(tag.name.lastIndexOf(":") + 1).toLowerCase();
		if (!path.length && name !== root) throw Error("Unexpected root");
		if (
			++nodes > 100000 ||
			path.length >= 128 ||
			Object.keys(tag.attributes).length > 128
		)
			throw Error("Excessive XML complexity");
		open(name, tag.attributes, path);
		path.push(name);
	});
	parser.on("closetag", () => {
		const name = path.pop();
		if (!name) throw Error("Unbalanced XML");
		close(name);
	});
	parser.on("text", write);
	parser.on("cdata", write);
	parser.write(text).close();
}

function readingOrder(files: Map<string, string>) {
	let opf = "";
	xml(files.get("META-INF/container.xml"), "container", (name, attrs, path) => {
		if (
			name === "rootfile" &&
			!opf &&
			(path.length === 1 || (path.length === 2 && path[1] === "rootfiles"))
		)
			opf = archiveName(attrs["full-path"] ?? "");
	});
	const items = new Map<string, { href: string; media: string | undefined }>();
	const paths = new Set<string>();
	const spine: string[] = [];
	let manifests = 0,
		spines = 0;
	xml(files.get(opf), "package", (name, a, path) => {
		if (name === "manifest" && (path.length !== 1 || ++manifests !== 1))
			throw Error("Invalid manifest");
		if (name === "spine" && (path.length !== 1 || ++spines !== 1))
			throw Error("Invalid spine");
		if (name === "item") {
			if (
				path.length !== 2 ||
				path[1] !== "manifest" ||
				!a.id ||
				!a.href ||
				items.has(a.id) ||
				items.size >= 2000
			)
				throw Error("Invalid manifest item");
			const href = resolve(opf, a.href);
			if (paths.has(href)) throw Error("Ambiguous resource");
			paths.add(href);
			items.set(a.id, { href, media: a["media-type"] });
		}
		if (name === "itemref") {
			if (
				path.length !== 2 ||
				path[1] !== "spine" ||
				!a.idref ||
				spine.length >= 2000
			)
				throw Error("Invalid spine entry");
			if (a.linear !== "no") spine.push(a.idref);
		}
	});
	if (!spine.length || new Set(spine).size !== spine.length)
		throw Error("Invalid reading order");
	return spine.map((id) => {
		const item = items.get(id);
		if (
			!item ||
			!/\.x?html?$/i.test(item.href) ||
			(item.media &&
				!["application/xhtml+xml", "text/html"].includes(item.media))
		)
			throw Error("Unsupported linear resource");
		return files.get(item.href);
	});
}

const boundary =
	/^(p|div|section|article|li|h[1-6]|blockquote|body|td|th|tr|dt|dd|pre|figcaption|hr)$/;
const ignored = new Set([
	"script",
	"style",
	"svg",
	"iframe",
	"object",
	"template",
	"noscript",
	"embed",
	"audio",
	"video",
	"canvas",
]);
export function epub(
	bytes: Uint8Array,
	add: (chapter: string, text: string) => void,
) {
	const sections = readingOrder(unpack(bytes));
	for (const [index, source] of sections.entries()) {
		let chapter = "Section " + (index + 1),
			body = false,
			skip = 0,
			text = "",
			found = false;
		function flush() {
			if (text.trim()) add(chapter, text);
			text = "";
		}
		xml(
			source,
			"html",
			(n, a, path) => {
				if (skip || ignored.has(n) || a.hidden !== undefined) {
					skip++;
					return;
				}
				if (n === "body") {
					if (found || path.length !== 1) throw Error("Invalid XHTML body");
					found = body = true;
				}
				if (!body) return;
				if (boundary.test(n)) flush();
				if (n === "br") text += " ";
			},
			(n) => {
				if (skip) {
					skip--;
					return;
				}
				if (!body) return;
				if (/^h[1-6]$/.test(n) && text.trim()) {
					chapter = text.trim();
					text = "";
				}
				if (boundary.test(n)) flush();
				if (n === "body") body = false;
			},
			(chunk) => {
				if (body && !skip) text += chunk;
			},
		);
		if (!found) throw Error("Missing XHTML body");
	}
}
