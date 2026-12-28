import { BookOpen, Heart } from "lucide-react";
import portraits from "./readers.webp";
import covers from "./covers.webp";
import type { Reader, ReaderProps } from "./types";
import { useSave } from "./useSave";
import "./friends.css";

export function Avatar({
	reader,
	size = 44,
}: {
	reader: Reader;
	size?: number;
}) {
	const { avatar } = reader;
	return (
		<span
			aria-hidden="true"
			className="friend-avatar"
			style={{
				width: size,
				height: size,
				backgroundImage: "url(" + portraits + ")",
				backgroundPosition:
					((avatar % 4) * 100) / 3 +
					"% " +
					(Math.floor(avatar / 4) * 100) / 3 +
					"%",
			}}
		/>
	);
}

// In reading order on the printed sheet, five covers per row.
const shelf = [
	["Walden", "Henry David Thoreau"],
	["Persuasion", "Jane Austen"],
	["The Time Machine", "H. G. Wells"],
	["Meditations", "Marcus Aurelius"],
	["The Great Gatsby", "F. Scott Fitzgerald"],
	["The Secret Garden", "Frances Hodgson Burnett"],
	["The Art of War", "Sun Tzu"],
	["The Odyssey", "Homer"],
	["White Nights", "Fyodor Dostoevsky"],
	["Little Women", "Louisa May Alcott"],
] as const;

export function bookAuthor(title: string) {
	return shelf.find(([name]) => name === title)?.[1] ?? "";
}

export function BookCover({ title }: { title: string }) {
	const index = shelf.findIndex(([name]) => name === title);
	if (index < 0)
		return (
			<span
				aria-hidden="true"
				className="friend-book friend-book-poster"
				data-tone={title.length % 4}
			>
				<BookOpen />
				<span>{title}</span>
			</span>
		);
	return (
		<span
			aria-hidden="true"
			className="friend-book"
			style={{
				backgroundImage: "url(" + covers + ")",
				backgroundPosition:
					(index % 5) * 25 + "% " + Math.floor(index / 5) * 100 + "%",
			}}
		/>
	);
}

export function ProgressRing({
	value,
	total,
	size = 90,
}: {
	value: number;
	total: number;
	size?: number;
}) {
	const progress = Math.min(value, total);
	return (
		<span
			className="goal-ring"
			role="img"
			aria-label={progress + " of " + total + (total === 1 ? " day" : " days")}
			style={{ width: size, height: size, fontSize: size * 0.3 }}
		>
			<svg viewBox="0 0 100 100" aria-hidden="true">
				<circle cx="50" cy="50" r="45" stroke="#cfdfd0" />
				<circle
					cx="50"
					cy="50"
					r="45"
					stroke="currentColor"
					pathLength="100"
					strokeLinecap="round"
					strokeDasharray="100"
					strokeDashoffset={100 - (100 * progress) / total}
				/>
			</svg>
			<span>
				{progress}
				<small>/{total}</small>
			</span>
		</span>
	);
}

export function Cheer({ reader, journal, dispatch }: ReaderProps) {
	const cheered = journal.cheered.includes(reader.id);
	const { save, saving } = useSave(dispatch);
	return (
		<button
			type="button"
			className="friend-cheer"
			aria-pressed={cheered}
			aria-label={"Cheer for " + reader.name}
			disabled={saving}
			aria-busy={saving}
			onClick={() => save({ type: "cheer", id: reader.id })}
		>
			<Heart aria-hidden="true" fill={cheered ? "currentColor" : "none"} />
			<span>{cheered ? "Cheered" : "Cheer"}</span>
		</button>
	);
}
