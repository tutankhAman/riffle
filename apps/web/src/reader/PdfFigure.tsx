import {
	createContext,
	useContext,
	useEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import type { PDFDocumentProxy, PDFDocumentLoadingTask } from "pdfjs-dist";
import { request } from "../library/private";
import type { PrivateBook } from "./bookmark";
import "./pdfFigure.css";

const Pdf = createContext<{
	doc?: PDFDocumentProxy;
	failed?: boolean;
	open?: (page: number) => void;
}>({});
export function PdfProvider({
	book,
	children,
}: {
	book: PrivateBook;
	children: ReactNode;
}) {
	const [doc, set] = useState<PDFDocumentProxy>();
	const [failed, fail] = useState(false);
	const [page, open] = useState(0);
	useEffect(() => {
		if (!book.pdf) return;
		const controller = new AbortController();
		let task: PDFDocumentLoadingTask | undefined;
		async function load() {
			const [{ openPdf }, data] = await Promise.all([
				import("../library/pdf"),
				request(book.owner, book.id + "/original", {
					signal: controller.signal,
				}).then((r) => r.arrayBuffer()),
			]);
			if (controller.signal.aborted) return;
			task = openPdf(data);
			const pdf = await task.promise;
			if (!controller.signal.aborted) set(pdf);
		}
		load().catch(() => {
			if (!controller.signal.aborted) fail(true);
		});
		return () => {
			controller.abort();
			void task?.destroy();
		};
	}, [book]);
	if (!book.pdf) return children;
	return (
		<Pdf.Provider value={{ ...(doc ? { doc } : {}), failed, open }}>
			{children}
			{doc && page > 0 && <Original doc={doc} page={page} open={open} />}
		</Pdf.Provider>
	);
}

async function render(
	doc: PDFDocumentProxy,
	n: number,
	width: number,
	signal: AbortSignal,
) {
	const page = await doc.getPage(n);
	signal.throwIfAborted();
	const box = page.getViewport({ scale: 1 });
	const viewport = page.getViewport({
		scale: Math.min(width / box.width, 2400 / box.height),
	});
	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil(viewport.width);
	canvas.height = Math.ceil(viewport.height);
	const task = page.render({ canvas, viewport, recordImages: true });
	const cancel = () => task.cancel();
	signal.addEventListener("abort", cancel);
	try {
		await task.promise;
		return {
			canvas,
			coords: page.imageCoordinates as ArrayLike<number> | null,
		};
	} finally {
		signal.removeEventListener("abort", cancel);
		page.cleanup();
	}
}

// PDF.js records three normalized corners for each painted image. Crop from
// the rendered page so masks, embedded labels and rotations stay intact.
async function figures({ canvas, coords }: Awaited<ReturnType<typeof render>>) {
	const images: Blob[] = [];
	if (!coords) return images;
	for (let i = 0; i + 5 < coords.length && images.length < 8; i += 6) {
		const x = coords[i]!,
			y = coords[i + 1]!,
			u = coords[i + 2]!,
			v = coords[i + 3]!,
			a = coords[i + 4]!,
			b = coords[i + 5]!;
		const left = Math.min(x, u, a, u + a - x),
			top = Math.min(y, v, b, v + b - y);
		const w = Math.max(x, u, a, u + a - x) - left,
			h = Math.max(y, v, b, v + b - y) - top;
		if (w < 0.16 || h < 0.045 || w > 1.01 || h > 1.01) continue;
		const crop = document.createElement("canvas");
		crop.width = Math.ceil(w * canvas.width);
		crop.height = Math.ceil(h * canvas.height);
		crop
			.getContext("2d")!
			.drawImage(canvas, -left * canvas.width, -top * canvas.height);
		const image = await new Promise<Blob | null>((resolve) =>
			crop.toBlob(resolve),
		);
		if (image) images.push(image);
	}
	return images;
}
export function PdfFigure({ page }: { page: number }) {
	const { doc, failed, open } = useContext(Pdf);
	const root = useRef<HTMLDivElement>(null);
	const [images, set] = useState<string[]>([]);
	useEffect(() => {
		if (!doc || !root.current) return;
		const controller = new AbortController();
		const { signal } = controller;
		const urls: string[] = [];
		async function preview(pdf: PDFDocumentProxy) {
			const [{ hasPictures }, source] = await Promise.all([
				import("../library/pdf"),
				pdf.getPage(page),
			]);
			signal.throwIfAborted();
			if (!(await hasPictures(source))) {
				source.cleanup();
				return;
			}
			signal.throwIfAborted();
			const images = await figures(await render(pdf, page, 1280, signal));
			if (signal.aborted) return;
			for (const image of images) urls.push(URL.createObjectURL(image));
			set(urls);
		}
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry?.isIntersecting) return;
				observer.disconnect();
				preview(doc).catch(() => {
					/* Original page access is independent of previews. */
				});
			},
			{ root: root.current.closest(".volume-text"), rootMargin: "100% 100%" },
		);
		observer.observe(root.current);
		return () => {
			controller.abort();
			observer.disconnect();
			for (const url of urls) URL.revokeObjectURL(url);
		};
	}, [doc, page]);
	return (
		<div ref={root} className="pdf-figures">
			{images.map((src, i) => (
				<button key={page + "-" + i} type="button" onClick={() => open?.(page)}>
					<img src={src} alt={"Figure " + (i + 1) + " on PDF page " + page} />
				</button>
			))}
			<button type="button" disabled={!doc} onClick={() => open?.(page)}>
				{failed ? "Original unavailable" : "View original page " + page}
			</button>
		</div>
	);
}
function Original({
	doc,
	page,
	open,
}: {
	doc: PDFDocumentProxy;
	page: number;
	open: (n: number) => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const body = useRef<HTMLDivElement>(null);
	const [zoom, toggle] = useState(false);
	const [status, say] = useState("");
	useEffect(() => {
		dialog.current?.showModal();
	}, []);
	useEffect(() => {
		const controller = new AbortController();
		body.current?.replaceChildren();
		say("Loading page…");
		render(doc, page, 1800, controller.signal)
			.then(({ canvas }) => {
				if (controller.signal.aborted) return;
				body.current?.replaceChildren(canvas);
				body.current?.scrollTo(0, 0);
				say("");
			})
			.catch(() => {
				if (!controller.signal.aborted) say("Couldn’t load this page.");
			});
		return () => controller.abort();
	}, [doc, page]);
	return (
		<dialog
			ref={dialog}
			className="pdf-original"
			aria-label="Original PDF"
			onClose={() => open(0)}
		>
			<nav>
				<button
					type="button"
					disabled={page <= 1}
					onClick={() => open(page - 1)}
				>
					Previous
				</button>
				<span>
					{page} / {doc.numPages}
				</span>
				<button
					type="button"
					disabled={page >= doc.numPages}
					onClick={() => open(page + 1)}
				>
					Next
				</button>
				<button type="button" onClick={() => toggle(!zoom)}>
					{zoom ? "Fit" : "Zoom"}
				</button>
				<button type="button" onClick={() => dialog.current?.close()}>
					Close
				</button>
			</nav>
			{status && <p role="status">{status}</p>}
			<div ref={body} data-zoom={zoom} />
		</dialog>
	);
}
