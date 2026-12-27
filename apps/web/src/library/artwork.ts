import { bookLanguage } from "@riffle/core/languages";
import type { Details } from "@riffle/core/imports";
import { Unzip, UnzipInflate } from "fflate";

function paint(canvas: HTMLCanvasElement) {
	const ctx = canvas.getContext("2d")!;
	const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
	const colors = new Map<number, number>();
	let peak = 0,
		color = "#354743";
	for (let i = 0; i < pixels.length; i += 32) {
		const r = pixels[i]! >> 4,
			g = pixels[i + 1]! >> 4,
			b = pixels[i + 2]! >> 4;
		const key = r * 256 + g * 16 + b;
		const n = (colors.get(key) ?? 0) + 1;
		colors.set(key, n);
		if (n > peak) {
			peak = n;
			color =
				"#" +
				[r, g, b]
					.map((c) => (c * 16 + 8).toString(16).padStart(2, "0"))
					.join("");
		}
	}
	for (const quality of [0.86, 0.7, 0.5, 0.3]) {
		const cover = canvas.toDataURL("image/jpeg", quality);
		if (cover.length <= 180000) return { cover, color };
	}
	throw Error();
}

export async function imageCover(file: Blob) {
	if (file.size > 8000000) throw Error();
	const picture = await createImageBitmap(file);
	try {
		if (picture.width < 32 || picture.height < 32) throw Error();
		const canvas = document.createElement("canvas");
		const scale = Math.min(480 / picture.width, 720 / picture.height, 1);
		canvas.width = picture.width * scale;
		canvas.height = picture.height * scale;
		const ctx = canvas.getContext("2d")!;
		ctx.fillStyle = "white";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
		return paint(canvas);
	} finally {
		picture.close();
	}
}

function entry(bytes: Uint8Array, name: string, limit = 500000) {
	const chunks: Uint8Array<ArrayBuffer>[] = [];
	let size = 0,
		seen = 0;
	const zip = new Unzip((file) => {
		if (++seen > 2000) throw Error();
		if (file.name !== name) return;
		file.ondata = (error, chunk) => {
			if (error) throw error;
			size += chunk.length;
			if (size > limit) throw Error();
			chunks.push(new Uint8Array(chunk));
		};
		file.start();
	});
	zip.register(UnzipInflate);
	for (let i = 0; i < bytes.length; i += 4096)
		zip.push(bytes.subarray(i, i + 4096), i + 4096 >= bytes.length);
	return new Blob(chunks);
}

const clean = (s: unknown) =>
	typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, 160) : "";
export async function inspect(file: File): Promise<Partial<Details>> {
	const data: Partial<Details> = {};
	try {
		if (/\.epub$/i.test(file.name)) {
			const bytes = new Uint8Array(await file.arrayBuffer());
			const xml = async (path: string) =>
				new DOMParser().parseFromString(
					await entry(bytes, path).text(),
					"application/xml",
				);
			const path = (await xml("META-INF/container.xml"))
				.querySelector("rootfile")
				?.getAttribute("full-path");
			if (!path) return data;
			const opf = await xml(path);
			const field = (tag: string) =>
				clean(opf.getElementsByTagNameNS("*", tag)[0]?.textContent);
			data.title = field("title");
			data.author = field("creator");
			if (field("language")) data.language = bookLanguage(field("language"));
			for (const node of opf.getElementsByTagNameNS("*", "identifier")) {
				const isbn = node.textContent
					?.replace(/^urn:isbn:/i, "")
					.replace(/[\s-]/g, "");
				if (isbn && /^(?:\d{9}[\dX]|\d{13})$/.test(isbn)) data.isbn = isbn;
			}
			const legacy = opf
				.querySelector('meta[name="cover"]')
				?.getAttribute("content");
			const item =
				opf.querySelector('item[properties~="cover-image"]') ??
				Array.from(opf.querySelectorAll("item")).find(
					(i) =>
						i.id === legacy ||
						/cover\.(png|jpe?g|webp)$/i.test(i.getAttribute("href") ?? ""),
				);
			const href = item?.getAttribute("href");
			if (href) {
				const name = decodeURIComponent(
					new URL(href, new URL(path, "https://book.invalid/")).pathname.slice(
						1,
					),
				);
				Object.assign(data, await imageCover(entry(bytes, name, 8000000)));
			}
		} else if (/\.pdf$/i.test(file.name)) {
			const pdf = await import("pdfjs-dist");
			pdf.GlobalWorkerOptions.workerSrc = (
				await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
			).default;
			const task = pdf.getDocument({
				data: await file.arrayBuffer(),
				maxImageSize: 16000000,
				useWasm: false,
			});
			try {
				const doc = await task.promise;
				const { info } = await doc.getMetadata();
				const meta = info as Record<string, unknown>;
				data.title = clean(meta.Title);
				data.author = clean(meta.Author);
				const page = await doc.getPage(1);
				const box = page.getViewport({ scale: 1 });
				const viewport = page.getViewport({
					scale: Math.min(480 / box.width, 720 / box.height),
				});
				const canvas = document.createElement("canvas");
				canvas.width = viewport.width;
				canvas.height = viewport.height;
				await page.render({ canvas, viewport }).promise;
				Object.assign(data, paint(canvas));
			} finally {
				await task.destroy();
			}
		}
	} catch {
		/* A damaged or unsupported jacket never blocks the book. */
	}
	return data;
}

export async function findCover({ title, isbn, author }: Details) {
	const options = {
		signal: AbortSignal.timeout(12000),
		referrerPolicy: "no-referrer",
		credentials: "omit",
	} as const;
	async function get(path: string) {
		const r = await fetch(
			"https://covers.openlibrary.org/b/" + path + "-L.jpg?default=false",
			options,
		);
		if (!r.ok) throw Error();
		return imageCover(await r.blob());
	}
	if (isbn)
		try {
			return await get("isbn/" + isbn);
		} catch {
			/* Try the work title next. */
		}
	const query = new URLSearchParams({
		title,
		fields: "cover_i,title,author_name",
		limit: "5",
	});
	if (author) query.set("author", author);
	const r = await fetch(
		"https://openlibrary.org/search.json?" + query,
		options,
	);
	if (!r.ok) throw Error();
	const { docs } = await r.json();
	const match = docs.find(
		(d: { cover_i: number }) =>
			Number.isSafeInteger(d.cover_i) && d.cover_i > 0,
	);
	if (!match) throw Error();
	return {
		...(await get("id/" + match.cover_i)),
		author: author || clean(match.author_name?.[0]),
	};
}
