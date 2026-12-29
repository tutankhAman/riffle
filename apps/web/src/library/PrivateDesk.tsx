import { ArrowRight, Headphones } from "lucide-react";
import { privateProgress } from "../reader/bookmark";
import { openLink } from "../navigation";
import { PrivateCover } from "./PrivateCover";
import { update } from "./session";
import type { ReaderData } from "@riffle/core/library";
import {
	privateCardId,
	defaults,
	mark,
	marks,
	status,
	type Item,
} from "./private";

export function privateBooks(owner: string, items: Item[], data: ReaderData) {
	return items.map((item) => {
		const personal = item.details ?? defaults(item.title);
		const progress = privateProgress(owner, item.id, item.total);
		const state = marks(owner, item.id);
		const keys = Array.from({ length: item.cardInfo?.count ?? 0 }, (_, i) =>
			privateCardId(item.id, i),
		);
		state.saved = [
			...new Set([
				...state.saved,
				...keys.flatMap((id, i) => (data.saved.includes(id) ? [i] : [])),
			]),
		];
		const finished = !!state.finished;
		return {
			private: true as const,
			owner,
			item,
			state,
			at: progress?.at || state.finished,
			completed: state.finished,
			percent: finished ? 100 : (progress?.percent ?? 0),
			story: { ...personal, personal, bookId: item.id, pages: item.pages },
			finished,
			reading: !!progress && !finished,
			liked: state.liked || keys.some((id) => data.ideaLikes?.includes(id)),
			saved: state.saved,
		};
	});
}
export function PrivateDesk({
	book,
}: {
	book: ReturnType<typeof privateBooks>[number];
}) {
	const { owner, item, story, percent, reading, finished, state } = book;
	const base = "/imports/" + item.id;
	if (item.stage !== "ready")
		return (
			<section className="current-book" aria-label="Selected book">
				<div className="desk">
					<div className="pending-cover">
						<PrivateCover details={story.personal} />
					</div>
					<div className="desk-copy">
						<h2>Saved to Library</h2>
						<div className="desk-title">
							<h3>{item.title}</h3>
						</div>
					</div>
					{item.stage === "processing" ? (
						<p role="status">Extracting text… You can leave this page.</p>
					) : (
						<p role="alert">
							Couldn’t extract text.{" "}
							<a href={base + "/edit"} onClick={openLink}>
								Retry import
							</a>
						</p>
					)}
				</div>
			</section>
		);
	return (
		<section className="current-book" aria-label="Selected book">
			<div className="desk">
				<a href={base} onClick={openLink} aria-label={"Read " + item.title}>
					<PrivateCover details={story.personal} />
				</a>
				<div className="desk-copy">
					<h2>
						{reading
							? "Continue reading"
							: finished
								? "Finished reading"
								: "Private book"}
					</h2>
					<div className="desk-title">
						<h3>{item.title}</h3>
						<span>{story.author}</span>
					</div>
				</div>
				<p>
					{item.cardInfo?.synopsis ||
						item.format.toUpperCase() +
							" · About " +
							item.pages +
							(item.pages === 1 ? " page" : " pages")}
				</p>
				<div className="desk-actions">
					{(reading || finished) && (
						<div className="book-progress">
							<span>Reading progress</span>
							<strong>{percent}% read</strong>
							<progress
								max={100}
								value={percent}
								aria-label="Reading progress"
							/>
						</div>
					)}
					<div className="desk-controls">
						<a className="desk-read" href={base} onClick={openLink}>
							{reading ? "Resume book" : "Read"}
							<ArrowRight />
						</a>
						<a
							className="desk-listen"
							href={base + "/listen"}
							onClick={openLink}
						>
							<Headphones /> Listen
						</a>
					</div>
					{item.cardInfo && <span role="status">{status(item)}</span>}
					{item.cardInfo && item.cardInfo.status !== "ready" ? (
						<a href={base + "/cards"} onClick={openLink}>
							{item.cardInfo.status === "failed"
								? "Retry cards"
								: "View progress"}
						</a>
					) : (
						<a href={base + "/edit"} onClick={openLink}>
							Edit details &amp; cards
						</a>
					)}
					<details className="book-record">
						<summary>
							{state.seen.length} ideas explored · {state.saved.length} saved
						</summary>
						{state.saved.map((index) => (
							<div key={index}>
								<a href={base + "/source-" + index} onClick={openLink}>
									Saved idea {index + 1}
								</a>
								<button
									type="button"
									onClick={() => {
										mark(owner, item.id, {
											saved: marks(owner, item.id).saved.filter(
												(n) => n !== index,
											),
										});
										update((value) => ({
											...value,
											saved: value.saved.filter(
												(id) => id !== privateCardId(item.id, index),
											),
										}));
									}}
								>
									Unsave
								</button>
							</div>
						))}
						<div>
							<button
								type="button"
								onClick={() => mark(owner, item.id, { liked: !state.liked })}
							>
								{state.liked ? "Unlike" : "Like"} book
							</button>
							<button
								type="button"
								onClick={() =>
									mark(owner, item.id, { finished: finished ? 0 : Date.now() })
								}
							>
								{finished ? "Mark unfinished" : "Mark finished"}
							</button>
						</div>
					</details>
				</div>
			</div>
		</section>
	);
}
