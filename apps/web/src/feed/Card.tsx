import { useCardLanguage } from "./CardLanguage";
import { languageTag } from "@riffle/core/languages";
import { isPrepared, type Story } from "@riffle/core/catalog";
import { translations } from "@riffle/core/hindi";
import { ArrowRight, Bookmark, ChevronRight, Heart } from "lucide-react";
import { cardTheme } from "./cardTheme";
import { coverUrl } from "./covers";
import { illustration } from "./illustrations";
import { useState } from "react";
import { useSession } from "../library/session";
import { useMedia } from "../useMedia";
import { usePreview } from "../library/usePreview";

import { HookPlayer } from "../narration/HookPlayer";
import { Player, switchText } from "../narration/Player";
import { openLink } from "../navigation";
import { PreparedCover } from "../reader/PreparedCover";
export function BookLink({
	story,
	print,
}: {
	story: Story;
	print?: string | undefined;
}) {
	const [failedPrint, setFailedPrint] = useState<string>();
	return (
		<a
			onClick={openLink}
			className="book flex items-center gap-3"
			href={`#/book/${story.id}`}
		>
			{isPrepared(story) && (!print || failedPrint === print) ? (
				<PreparedCover story={story} size="thumbnail" />
			) : (
				<img
					alt=""
					src={print ?? story.cover}
					loading="lazy"
					width="38"
					height="50"
					onError={print ? () => setFailedPrint(print) : undefined}
				/>
			)}
			<div>
				<strong>{story.title}</strong>
				<span>{story.author}</span>
			</div>
			<ChevronRight />
		</a>
	);
}

function Artwork({ story, active }: { story: Story; active: boolean }) {
	const [failed, setFailed] = useState(false);
	const print = isPrepared(story) ? illustration(story.bookId) : story.cover;
	if (!print || (isPrepared(story) && failed))
		return isPrepared(story) ? (
			<PreparedCover story={story} size="panel" />
		) : null;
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
			className="print panel"
			fetchPriority={active ? "high" : "low"}
			src={print}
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
	const [speaker, setSpeaker] = useState<HTMLDivElement | null>(null);
	const { hindi } = useSession().data.taste;
	const localized = useCardLanguage(active && isPrepared(story), story.id);
	const translation = translations[story.id];
	const copy = hindi && translation?.hook ? translation : story;
	const translated = copy !== story;
	// A Hindi card may be a single sentence. Split only at an existing sentence boundary.
	const split =
		isPrepared(story) && translated
			? copy.hook.match(/^(.+[।?!])\s+(.+)$/u)
			: null;
	const setup = localized.copy
		? localized.copy.setup
		: isPrepared(story) && !translated
			? story.setup
			: split?.[1];
	const lang = localized.copy
		? languageTag(localized.locale)
		: translated
			? "hi"
			: "en";
	const hook = localized.copy?.hook ?? split?.[2] ?? copy.hook;
	const heading = usePreview(
		active ? story : undefined,
		[setup, hook, copy.question].join(" ").trim(),
	);
	const desktop = useMedia("(min-width: 960px)");
	const actions = (
		<div className="card-actions">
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
	);
	const speakerSlot = import.meta.env?.VITE_RIFFLE_READER_ONLY !== "true" &&
		active &&
		isPrepared(story) && <div className="speaker-slot" ref={setSpeaker} />;
	return (
		<>
			<article className="card" style={cardTheme(story.bookId)}>
				<div className="art">
					<Artwork story={story} active={active} />
					{active && !isPrepared(story) && (
						<>
							{!desktop && <Player story={story} layer="hook" />}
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
				{active && isPrepared(story) && speaker && (
					<HookPlayer
						story={story}
						locale={localized.locale}
						waiting={localized.waiting}
						speaker={speaker}
					/>
				)}
				<div className="copy">
					{!desktop && speakerSlot}
					{localized.notice}
					{setup && (
						<p className="setup" lang={lang}>
							{setup}
						</p>
					)}
					<h1
						className={setup ? "question" : undefined}
						ref={heading}
						lang={lang}
					>
						{isPrepared(story) ? (
							hook
						) : story.format === "Quote" ? (
							<q>{copy.hook}</q>
						) : (
							copy.hook
						)}{" "}
						{copy.question && <em>{copy.question}</em>}
					</h1>
					<BookLink
						story={story}
						print={isPrepared(story) ? coverUrl(story.bookId) : undefined}
					/>
					<div className="continue">
						<a
							lang={translated ? "hi" : "en"}
							onClick={openLink}
							className="primary"
							href={`#/read/${story.id}`}
						>
							{isPrepared(story)
								? translated
									? "आगे पढ़ें"
									: "Keep reading"
								: copy.action}
							{isPrepared(story) && translated && (
								<span className="sr-only" lang="hi">
									{" "}
									· मूल पाठ अंग्रेज़ी में
								</span>
							)}
							<ArrowRight />
						</a>
						{!desktop && actions}
					</div>
				</div>
			</article>
			{desktop && active && (
				<div className="desktop-actions">
					{actions}
					{speakerSlot}
					{!isPrepared(story) && <Player story={story} layer="hook" />}
				</div>
			)}
		</>
	);
}
