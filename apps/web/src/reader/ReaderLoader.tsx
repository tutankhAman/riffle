import { BookOpen } from "lucide-react";
import { openingLine } from "./opening";
import "./loader.css";

export function ReaderLoader() {
	return (
		<div className="reader-loader" role="status" aria-label="Opening book">
			<span className="sr-only">Opening book…</span>
			<BookOpen aria-hidden="true" />
			<span>{openingLine()}</span>
		</div>
	);
}
