import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { X, Check, ArrowRight } from "lucide-react";
import { Logo } from "../Logo";
import { openLink } from "../navigation";
import green from "../account/covers/persuasion.webp";
import blue from "../account/covers/the-great-gatsby.webp";
import red from "../account/covers/pride-and-prejudice.webp";
import "./importFlow.css";

export function ImportFlow({
	children,
	bookId,
}: {
	children: ReactNode;
	bookId?: string;
}) {
	const library = bookId ? "#/library/" + bookId : "#/library";
	const ref = useRef<HTMLDialogElement>(null);
	const [drag, setDrag] = useState(false);
	useLayoutEffect(() => {
		const dialog = ref.current!;
		dialog.showModal();
		return () => dialog.close();
	}, []);
	return (
		<dialog
			ref={ref}
			className="imports import-flow"
			aria-label="Add your own book"
			onCancel={(e) => {
				e.preventDefault();
				location.hash = library;
			}}
			onDragOver={(e) => {
				e.preventDefault();
				if (ref.current?.querySelector(".upload-book input[type=file]:enabled"))
					setDrag(true);
			}}
			onDragLeave={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node | null))
					setDrag(false);
			}}
			onDrop={(e) => {
				e.preventDefault();
				setDrag(false);
				const input = ref.current?.querySelector<HTMLInputElement>(
					".upload-book input[type=file]:enabled",
				);
				if (!input || !e.dataTransfer.files.length) return;
				input.files = e.dataTransfer.files;
				input.dispatchEvent(new Event("change", { bubbles: true }));
			}}
			data-drag={drag}
		>
			<header>
				<Logo />
				<a href={library} onClick={openLink}>
					Back to Library <X size={17} />
				</a>
			</header>
			<div className="import-body">{children}</div>
		</dialog>
	);
}

export function ChooseBook({ cloud, busy }: { cloud: boolean; busy: boolean }) {
	const [file, setFile] = useState<File>();
	const [version, change] = useState(0);
	return (
		<>
			<div className="book-fan" aria-hidden="true">
				{[blue, red, green].map((src) => (
					<span key={src} className="jacket">
						<img src={src} alt="" />
					</span>
				))}
			</div>
			<h1>{file ? "Import this book?" : "Bring your own book"}</h1>
			{!file && (
				<p className="import-intro">Turn your book into a Riffle experience.</p>
			)}
			<label className="file-picker" data-chosen={!!file}>
				{file ? (
					<>
						<Check size={16} />
						{file.name} · Change
					</>
				) : (
					"Choose a book"
				)}
				<input
					aria-label="Choose a book"
					type="file"
					name="file"
					required
					disabled={busy}
					accept=".epub,.pdf,.txt"
					onChange={(e) => {
						setFile(e.target.files?.[0]);
						change((n) => n + 1);
					}}
				/>
			</label>
			{!file ? (
				<p>Or drop a PDF, EPUB or TXT here · Up to 16 MB</p>
			) : (
				<fieldset className="import-consent" key={version} disabled={busy}>
					<label>
						<input type="checkbox" required /> I have permission to import this
						book.
					</label>
					{cloud && /\.pdf$/i.test(file.name) && (
						<>
							<label>
								PDF language{" "}
								<select name="language">
									<option value="en-IN">English</option>
									<option value="hi-IN">Hindi</option>
								</select>
							</label>
							<label>
								<input type="checkbox" required name="consent" /> I agree to
								send this PDF to Sarvam Document AI for text extraction and OCR.
							</label>
						</>
					)}
					<button type="submit" className="primary">
						{busy ? "Importing book…" : "Import book"}
						<ArrowRight />
					</button>
				</fieldset>
			)}
		</>
	);
}
