import type { PreparedStory } from "@riffle/core/catalog";
import { Headphones, Pause, Play, Square } from "lucide-react";
import { SpokenDispatch, type Passage } from "./Spoken";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { account } from "../account/port";
import { bookmarks, type Bookmark } from "./bookmark";
import { prepare, type Cursor } from "./bookAudio";
import "./book.css";

type Clip = ReturnType<typeof prepare>;
type State = "idle" | "loading" | "playing" | "paused" | "failed" | "ended";
const speeds = [0.75, 1, 1.25, 1.5, 2];

export function BookPlayer({
	story,
	privateReader,
	firstBlock,
	currentBlock,
	onHeard,
	onBlock,
}: {
	story: Pick<PreparedStory, "editionId" | "bookId" | "id">;
	privateReader?: string;
	firstBlock?: number;
	currentBlock?: () => number;
	onHeard?: (block: number, ms: number) => void;
	onBlock?: (block: number) => void;
}) {
	const highlight = useContext(SpokenDispatch);
	const [passage, setPassage] = useState<Passage | null>(null);
	const [marks] = useState(() => bookmarks(story, account));
	const [saved, setSaved] = useState<Bookmark | null>(null);
	const [state, setState] = useState<State>("idle");
	const [elapsed, setElapsed] = useState(0);
	const [duration, setDuration] = useState(0);
	const [cursor, setCursor] = useState<Cursor>();
	const current = useRef<Clip | null>(null);
	const ahead = useRef<Clip | null>(null);
	const speed = useRef(1);
	const paused = useRef(false);
	const [rate, setRate] = useState(1);
	const retry = useRef<Cursor | undefined>(undefined);
	const began = useRef(false);
	const uninterrupted = useRef(false);
	const last = useRef<Bookmark | null>(null);

	function save(mark: Bookmark | null) {
		last.current = mark;
		setSaved(mark);
		void marks.save(mark).catch(() => {});
	}

	function release() {
		current.current?.dispose();
		ahead.current?.dispose();
		current.current = null;
		ahead.current = null;
	}

	useLayoutEffect(() => {
		let active = true;
		void marks
			.load()
			.then((point) => {
				if (active && !began.current) setSaved(point);
			})
			.catch(() => {});
		const leave = () => {
			release();
			setState("idle");
		};
		window.addEventListener("pagehide", leave);
		return () => {
			active = false;
			window.removeEventListener("pagehide", leave);
			release();
		};
	}, [marks]);

	useLayoutEffect(() => {
		if (!cursor || (state !== "playing" && state !== "paused")) return;
		highlight(passage?.text ? passage : null);
		onBlock?.(cursor.block);
		return () => highlight(null);
	}, [state, cursor, highlight, passage, onBlock]);

	function stop() {
		const player = current.current?.player;
		if (player && !player.ended && cursor && state !== "loading")
			save({
				edition: story.editionId,
				...cursor,
				seconds: player.currentTime,
			});
		release();
		setState("idle");
	}

	function fail() {
		release();
		setState("failed");
	}

	function play(clip: Clip) {
		const { player, signal } = clip;
		paused.current = false;
		player.playbackRate = speed.current;
		setState("loading");
		void player.play().catch((error: unknown) => {
			if (signal.aborted) return;
			if (error instanceof DOMException && error.name === "NotAllowedError")
				setState("paused");
			else fail();
		});
	}

	async function start(point?: Cursor, offset = 0, prepared?: Clip) {
		began.current = true;
		retry.current = point;
		release();
		setCursor(point);
		setElapsed(0);
		setDuration(0);
		setState("loading");
		const clip = prepared ?? prepare(story.id, point, privateReader);
		current.current = clip;
		const { player, signal } = clip;
		const result = await clip.ready;
		if (signal.aborted) return;
		if (!result || player.error) return fail();
		const { position, next } = result;
		if (!prepared || position.segment === 0)
			uninterrupted.current = position.segment === 0 && offset === 0;
		setPassage(result.passage);
		setCursor(position);
		retry.current = position;
		const options = { signal };
		function updateDuration() {
			if (Number.isFinite(player.duration)) setDuration(player.duration);
		}
		function remember() {
			if (player.ended) return;
			const seconds = player.currentTime;
			retry.current = position;
			save({ edition: story.editionId, ...position, seconds });
		}
		function updateTime() {
			setElapsed(player.currentTime);
			if (paused.current || player.paused || player.ended) return;
			const remaining =
				(player.duration - player.currentTime) / player.playbackRate;
			if (next && !ahead.current && remaining > 0 && remaining <= 5)
				ahead.current = prepare(story.id, next, privateReader);
			if (Math.abs(player.currentTime - (last.current?.seconds ?? 0)) >= 2)
				remember();
		}
		player.addEventListener(
			"playing",
			() => {
				setState("playing");
				remember();
				updateTime();
			},
			options,
		);
		player.addEventListener(
			"pause",
			() => {
				if (!player.ended) {
					remember();
					setState("paused");
				}
			},
			options,
		);
		player.addEventListener("durationchange", updateDuration, options);
		player.addEventListener("timeupdate", updateTime, options);
		player.addEventListener("error", fail, options);
		player.addEventListener(
			"ended",
			() => {
				if (paused.current) {
					setState("paused");
					return;
				}
				if (
					uninterrupted.current &&
					next?.block !== position.block &&
					Number.isFinite(player.duration) &&
					player.duration > 0
				) {
					onHeard?.(
						position.block,
						Math.max(1, Math.min(1000, Math.round(player.duration * 1000))),
					);
				}
				if (!next) {
					release();
					save(null);
					setState("ended");
					return;
				}
				const queued = ahead.current;
				ahead.current = null;
				save({ edition: story.editionId, ...next, seconds: 0 });
				void start(next, 0, queued ?? undefined);
			},
			options,
		);
		updateDuration();
		if (offset > 0) player.currentTime = offset;
		play(clip);
	}

	const active = state === "playing" || state === "paused";
	return (
		<div
			className="book-audio"
			role="group"
			aria-label="AI audiobook in English"
		>
			{active ? (
				<>
					<button
						type="button"
						className="pill"
						onClick={() => {
							const clip = current.current;
							if (!clip) return;
							if (state === "paused") play(clip);
							else {
								paused.current = true;
								clip.player.pause();
							}
						}}
					>
						{state === "paused" ? <Play /> : <Pause />}
						{state === "paused" ? "Resume" : "Pause"}
					</button>
					<button
						type="button"
						className="circle"
						aria-label="Stop audiobook"
						onClick={stop}
					>
						<Square />
					</button>
					<div className="timeline">
						<input
							type="range"
							aria-label="Seek audio segment"
							min={0}
							max={duration}
							step={0.1}
							disabled={!duration}
							value={Math.min(duration, elapsed)}
							onChange={(event) => {
								const player = current.current?.player;
								if (player) {
									uninterrupted.current = false;
									player.currentTime = event.target.valueAsNumber;
									setElapsed(player.currentTime);
									if (cursor)
										save({
											edition: story.editionId,
											...cursor,
											seconds: player.currentTime,
										});
								}
							}}
						/>
						<span>{Math.floor(elapsed)}s</span>
						<select
							aria-label="Audiobook speed"
							value={rate}
							onChange={(event) => {
								const value = Number(event.target.value);
								speed.current = value;
								setRate(value);
								if (current.current)
									current.current.player.playbackRate = value;
							}}
						>
							{speeds.map((value) => (
								<option key={value} value={value}>
									{value}×
								</option>
							))}
						</select>
					</div>
				</>
			) : state === "loading" ? (
				<button className="pill" type="button" onClick={stop}>
					Cancel audio
				</button>
			) : (
				<>
					{state === "failed" && (
						<button
							type="button"
							className="pill"
							onClick={() => void start(retry.current)}
						>
							Retry audio
						</button>
					)}
					{saved && (
						<button
							type="button"
							className="pill"
							onClick={() => void start(saved, saved.seconds)}
						>
							Resume ¶ {saved.block + 1}
						</button>
					)}
					<button
						className="pill"
						type="button"
						onClick={() =>
							void start(
								firstBlock === undefined
									? undefined
									: { block: currentBlock?.() ?? firstBlock, segment: 0 },
							)
						}
					>
						<Headphones />
						Listen from here
					</button>
					<button
						type="button"
						onClick={() => void start({ block: 0, segment: 0 })}
					>
						From beginning
					</button>
				</>
			)}
			{active && passage?.text && (
				<div
					key={passage.block + "-" + passage.offset}
					className="spoken-caption"
					lang="en"
				>
					<mark className="spoken">{passage.text}</mark>
				</div>
			)}
			<span role="status">
				{state === "loading"
					? "Preparing audio…"
					: state === "failed"
						? "Audio unavailable"
						: state === "ended"
							? "End of audiobook"
							: active && cursor
								? "English · ¶ " +
									(cursor.block + 1) +
									" · Part " +
									(cursor.segment + 1)
								: "AI narration · English"}
			</span>
		</div>
	);
}
