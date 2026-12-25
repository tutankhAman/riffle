import { openLink } from "../navigation";
import {
	ArrowRight,
	Bookmark,
	Clock3,
	Headphones,
	Pause,
	ChevronRight,
} from "lucide-react";
import { useRef, useState, useEffect } from "react";
import type { Story } from "../fixtures/catalog";

function Listen({ src }: { src: string }) {
	const audio = useRef<HTMLAudioElement>(null);
	useEffect(() => {
		const player = audio.current;
		return () => player?.pause();
	}, []);
	const [playing, setPlaying] = useState(false);
	const [failed, setFailed] = useState(false);
	async function toggle() {
		const player = audio.current;
		if (!player) return;
		if (!player.paused) {
			player.pause();
			return;
		}
		if (failed) player.load();
		setFailed(false);
		try {
			await player.play();
		} catch (error) {
			if (error instanceof DOMException && error.name === "AbortError") return;
			setFailed(true);
		}
	}
	return (
		<>
			<audio
				ref={audio}
				src={src}
				preload="none"
				onPlaying={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onError={() => {
					setPlaying(false);
					setFailed(true);
				}}
			/>
			<button className="listen" type="button" onClick={toggle}>
				{playing ? <Pause /> : <Headphones />}
				{failed ? "Retry audio" : playing ? "Pause" : "Listen"}
			</button>
		</>
	);
}

export function BookLink({ story }: { story: Story }) {
	return (
		<a
			onClick={openLink}
			className="book flex items-center gap-3"
			href={`#/book/${story.id}`}
		>
			<img alt="" src={story.cover} width="38" height="50" />
			<div>
				<strong>{story.title}</strong>
				<span>{story.author}</span>
			</div>
			<ChevronRight />
		</a>
	);
}

export function Card({
	story,
	saved,
	onSave,
}: {
	story: Story;
	saved: boolean;
	onSave: () => void;
}) {
	return (
		<article className="card">
			<div className="art">
				<img alt="" src={story.cover} />
				{story.audio && <Listen src={story.audio} />}
			</div>
			<div className="copy">
				<div className="flex items-center justify-between gap-3">
					<span className="label">
						{story.genre} <span>·</span>{" "}
						{story.access === "complete" ? "Retelling" : "Original"}
					</span>
					<button
						className="circle"
						aria-label="Save idea"
						aria-pressed={saved}
						type="button"
						onClick={onSave}
					>
						<Bookmark fill={saved ? "currentColor" : "none"} />
					</button>
				</div>
				<h1>
					{story.hook} <em>{story.question}</em>
				</h1>
				<div className="flex flex-wrap items-center gap-4">
					<a onClick={openLink} className="primary" href={`#/read/${story.id}`}>
						{story.action}
						<ArrowRight />
					</a>
					<span className="time flex items-center gap-1">
						<Clock3 /> &lt; 1 min
					</span>
				</div>
				<BookLink story={story} />
			</div>
		</article>
	);
}
