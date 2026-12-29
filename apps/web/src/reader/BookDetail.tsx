import { artUrl } from "../feed/art";
import { coverUrl } from "../feed/covers";
import { synopses } from "../feed/synopses";
import { update, useSession } from "../library/session";
import { metrics, toggle } from "@riffle/core/library";
import { useState, useEffect, lazy, Suspense } from "react";
import { PreparedCover } from "./PreparedCover";
import {
	bookOrder,
	isPrepared,
	sourceLabel,
	type Story,
} from "@riffle/core/catalog";
import { openLink } from "../navigation";
import { resume, resumeMode, type Position } from "./positions";

const Preview = lazy(() =>
	import("./Preview").then((m) => ({ default: m.Preview })),
);
export function BookDetail({ story }: { story: Story }) {
	const { data } = useSession();
	const progress = metrics(story, data.history[story.bookId]);
	const volume = data.history[story.bookId]?.volume;
	const liked = data.likes.includes(story.bookId);
	const chapters = bookOrder(story);
	const original = isPrepared(story)
		? artUrl(story.bookId, "covers")
		: undefined;
	const [broken, setBroken] = useState<string>();
	const art = isPrepared(story)
		? broken === original
			? coverUrl(story.bookId)
			: original
		: story.cover;
	const [artFailed, setArtFailed] = useState(false);
	const synopsis = synopses[story.bookId];
	const first = chapters[0] ?? story;
	const [last, setLast] = useState<Position>();
	const [mode, setMode] = useState<Story>();
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		let active = true;
		Promise.all([resume(story), resumeMode(story)])
			.then(([position, card]) => {
				if (active) {
					setLast(position);
					setMode(card);
				}
			})
			.catch(() => {
				if (active) setFailed(true);
			});
		return () => {
			active = false;
		};
	}, [story]);
	const action =
		story.access === "retelling"
			? "Read retelling"
			: story.access === "excerpt"
				? "Read excerpt"
				: "Read story";
	return (
		<>
			<div className="edition">
				{isPrepared(story) && (!art || artFailed) ? (
					<PreparedCover story={story} size="cover" />
				) : (
					<img
						className="cover"
						alt=""
						src={art}
						onError={() => {
							if (art === original && original !== coverUrl(story.bookId))
								setBroken(original);
							else setArtFailed(true);
						}}
					/>
				)}
				<div>
					<span className="label">{story.genre}</span>
					<h1>{story.title}</h1>
					<p>
						{story.author} ·{" "}
						{isPrepared(story)
							? story.access === "complete"
								? "Complete book in English"
								: "English excerpt"
							: sourceLabel(story)}
					</p>
				</div>
			</div>
			{synopsis && <p className="synopsis">{synopsis}</p>}
			{isPrepared(story) && story.editionId === "pride-and-prejudice-v1" && (
				<Suspense fallback={null}>
					<Preview edition={story.editionId} />
				</Suspense>
			)}
			<div className="fine">
				{progress.count} of {progress.ideas} ideas explored
				{progress.sourcePercent !== null
					? " · " + progress.sourcePercent + "% of book read"
					: progress.available
						? " · " +
							progress.read +
							" of " +
							progress.available +
							" available paragraphs read"
						: ""}
			</div>
			{isPrepared(story) && story.access === "complete" && (
				<div className="sample">
					<strong>Full book · English</strong>
					<div className="fine">
						Read every paragraph or listen with AI. Choose a chapter or start at
						the beginning.
					</div>
					<div className="actions">
						{volume?.edition === story.editionId && (
							<a
								className="primary"
								href={"/volume/" + story.id + "/" + volume.position + "?resume"}
								onClick={openLink}
							>
								Resume book · ¶ {volume.position + 1}
							</a>
						)}
						<a
							className="primary"
							href={"/volume/" + story.id + "/0"}
							onClick={openLink}
						>
							{import.meta.env?.VITE_RIFFLE_READER_ONLY === "true"
								? "Read book"
								: "Read or listen"}
						</a>
					</div>
				</div>
			)}
			<div className="actions">
				<button
					type="button"
					className="pill"
					aria-pressed={liked}
					onClick={() =>
						update((current) => ({
							...current,
							likes: toggle(current.likes, story.bookId),
						}))
					}
				>
					Like book
				</button>
				<a
					onClick={openLink}
					className={isPrepared(story) ? "pill" : "primary"}
					href={(isPrepared(story) ? "/idea/" : "/read/") + story.id}
				>
					{isPrepared(story) ? "Explore this idea" : action}
				</a>
				{story.credit === "Original" && (
					<a
						onClick={openLink}
						className="pill"
						href={"/source/" + first.id + "/1"}
					>
						{isPrepared(story) ? "Selected passages" : "Continuous reading"}
					</a>
				)}
			</div>
			<h2>Stay with this book</h2>
			{isPrepared(story) && (
				<div className="fine">Explore selected ideas in Book Mode.</div>
			)}
			{story.access === "retelling" && (
				<p>Editorial retellings in chapter order. Source text unavailable.</p>
			)}
			<div className="actions">
				<a className="pill" onClick={openLink} href={"/mode/" + first.id}>
					Start at the beginning
				</a>
				{mode && (
					<a className="pill" onClick={openLink} href={"/mode/" + mode.id}>
						Resume Book Mode
					</a>
				)}
				{last && (
					<a
						className="pill"
						onClick={openLink}
						href={
							story.credit === "Original"
								? "/source/" + last.id + "/" + last.paragraph
								: "/mode/" + last.id
						}
					>
						Resume
					</a>
				)}
			</div>
			{failed && (
				<p role="status">Reading position unavailable on this device.</p>
			)}
			{chapters.length > 1 && (
				<ol className="chapters">
					{chapters.map((item) => (
						<li key={item.id}>
							<a onClick={openLink} href={"/mode/" + item.id}>
								{sourceLabel(item)}
							</a>
						</li>
					))}
				</ol>
			)}
		</>
	);
}
