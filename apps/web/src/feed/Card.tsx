import { isPrepared, type Story } from "@riffle/core/catalog";
import { translations } from "@riffle/core/hindi";
import {
	ArrowRight,
	Bookmark,
	ChevronRight,
	Clock3,
	Heart,
} from "lucide-react";
import { useState } from "react";
import { useSession } from "../library/session";
import { usePreview } from "../library/usePreview";

import { HookPlayer } from "../narration/HookPlayer";
import { Player, switchText } from "../narration/Player";
import { openLink } from "../navigation";
import { PreparedCover } from "../reader/PreparedCover";
export function BookLink({ story }: { story: Story }) {
	return (
		<a
			onClick={openLink}
			className="book flex items-center gap-3"
			href={`#/book/${story.id}`}
		>
			{isPrepared(story) ? (
				<PreparedCover story={story} size="thumbnail" />
			) : (
				<img alt="" src={story.cover} width="38" height="50" />
			)}
			<div>
				<strong>{story.title}</strong>
				<span>{story.author}</span>
			</div>
			<ChevronRight />
		</a>
	);
}

function Artwork({ story }: { story: Story }) {
	const [failed, setFailed] = useState(false);
	return failed ? (
		<button
			type="button"
			className="pill retry-art"
			onClick={() => setFailed(false)}
		>
			Retry artwork
		</button>
	) : (
		<img
			alt=""
			draggable={false}
			src={story.cover}
			onError={() => setFailed(true)}
		/>
	);
}

export function Card({
	active = true,
	liked,
	onLike,
	story,
	saved,
	onSave,
}: {
	story: Story;
	active?: boolean;
	liked: boolean;
	onLike: () => void;
	saved: boolean;
	onSave: () => void;
}) {
	const { hindi, narrateHindi } = useSession().data.taste;
	const translation = translations[story.id];
	const copy = hindi && translation?.hook ? translation : story;
	const translated = copy !== story;
	const heading = usePreview(
		active ? story : undefined,
		[copy.hook, copy.question].join(" ").trim(),
	);
	return (
		<article className="card">
			<div className="art">
				{isPrepared(story) ? (
					<PreparedCover story={story} size="panel" />
				) : (
					<Artwork story={story} />
				)}
				{active && (
					<>
						{isPrepared(story) ? (
							<HookPlayer story={story} locale={narrateHindi ? "hi" : "en"} />
						) : (
							<Player story={story} layer="hook" />
						)}
						<button
							type="button"
							className="switch-text"
							aria-label="Switch text language"
							onClick={switchText}
						>
							{translated ? "EN" : "हिन्दी"}
						</button>
					</>
				)}
			</div>
			<div className="copy">
				<div className="flex items-center justify-between gap-3">
					<span className="label">
						{isPrepared(story) ? (
							<>
								{story.genre} <span>·</span> {story.chapter}
							</>
						) : (
							<>
								{story.format} <span>·</span> {story.credit}
								{translated ? " · Translation" : ""}
							</>
						)}
					</span>
					<button
						className="circle"
						aria-label={active ? "Like book" : undefined}
						aria-pressed={liked}
						type="button"
						onClick={onLike}
					>
						<Heart fill={liked ? "currentColor" : "none"} />
					</button>
					<button
						className="circle"
						aria-label={active ? "Save idea" : undefined}
						aria-pressed={saved}
						type="button"
						onClick={onSave}
					>
						<Bookmark fill={saved ? "currentColor" : "none"} />
					</button>
				</div>
				<h1 ref={heading} lang={translated ? "hi" : "en"}>
					{story.format === "Quote" ? <q>{copy.hook}</q> : copy.hook}{" "}
					{copy.question && <em>{copy.question}</em>}
				</h1>
				<div className="flex flex-wrap items-center gap-4">
					<a
						lang={translated ? "hi" : "en"}
						onClick={openLink}
						className="primary"
						href={`#/read/${story.id}`}
					>
						{copy.action}
						<ArrowRight />
					</a>
					<span className="time flex items-center gap-1">
						<Clock3 /> &lt; 1 min
						{isPrepared(story) && translated && (
							<span lang="hi"> · उत्तर अंग्रेज़ी में</span>
						)}
					</span>
				</div>
				<BookLink story={story} />
			</div>
		</article>
	);
}
