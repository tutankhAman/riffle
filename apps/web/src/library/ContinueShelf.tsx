import { BookOpen, Headphones } from "lucide-react";
import type { PreparedStory } from "@riffle/core/catalog";
import { metrics, type Entry } from "@riffle/core/library";
import { BookLink } from "../feed/Card";
import { coverUrl } from "../feed/covers";
import { openLink } from "../navigation";
import "./continue.css";

export function CurrentBook({
	story,
	entry,
	volume,
	children,
}: {
	story: PreparedStory;
	entry: Entry;
	volume: NonNullable<Entry["volume"]>;
	children: React.ReactNode;
}) {
	const { sourcePercent, count, ideas } = metrics(story, entry);
	const href = "#/volume/" + story.id + "/" + volume.position;
	const last = new Date(volume.at);
	return (
		<article className="current-book" aria-label={story.title}>
			<BookLink story={story} print={coverUrl(story.bookId)} />
			<div className="current-info">
				<small>
					Paragraph {volume.position + 1} ·{" "}
					<time dateTime={last.toISOString()}>
						{last.toLocaleDateString(undefined, {
							day: "numeric",
							month: "short",
						})}
					</time>
				</small>
				{sourcePercent !== null && (
					<div className="current-progress">
						<progress value={sourcePercent} max={100} aria-label="Book read" />
						<small>
							{sourcePercent === 0 && Object.keys(volume.weights).length
								? "<1"
								: sourcePercent}
							% read
						</small>
					</div>
				)}
			</div>
			<div className="current-controls">
				<a className="primary" href={href + "?resume"} onClick={openLink}>
					<BookOpen aria-hidden="true" /> Resume book
				</a>
				{import.meta.env?.VITE_RIFFLE_READER_ONLY !== "true" && (
					<a className="pill" href={href + "?listen"} onClick={openLink}>
						<Headphones aria-hidden="true" /> Listen
					</a>
				)}
			</div>
			<details>
				<summary>Reading history</summary>
				<div className="fine">
					{count} / {ideas} ideas explored · Last read {last.toLocaleString()}
				</div>
				<div className="actions">{children}</div>
			</details>
		</article>
	);
}
