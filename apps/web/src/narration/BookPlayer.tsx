import {
	narrationLanguages,
	type NarrationLocale,
	type ReaderVoice,
} from "@riffle/core/languages";
import { openLink } from "../navigation";
import { SpokenWords } from "./SpokenWords";
import type { ChapterTimeline } from "./chapterTimeline";
import { VolumeAudio, type AudioState } from "./VolumeAudio";
import { segmentAt } from "@riffle/core/speechSegments";
import type { PreparedStory } from "@riffle/core/catalog";
import { Headphones, Pause, Play, Square } from "lucide-react";
import { SpokenDispatch, type Passage } from "./Spoken";
import {
	useEffectEvent,
	useImperativeHandle,
	type Ref,
	useContext,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { account } from "../account/port";
import { bookmarks, type Bookmark } from "./bookmark";
import { prepare, type Cursor } from "./bookAudio";
import "./book.css";

type Clip = ReturnType<typeof prepare>;
type Stamp = Cursor & { duration: number };
const speeds = [0.75, 1, 1.25, 1.5, 2];

export function BookPlayer({
	control,
	story,
	chapter,
	privateReader,
	locale = "en",
	voice,
	translated = false,
	locateSpeech,
	firstBlock,
	currentOffset,
	currentText,
	onProgress,
	autoPlay,
	onActiveChange,
	currentBlock,
	onHeard,
	onBlock,
}: {
	control?: Ref<{ pause: () => void }>;
	story: Pick<PreparedStory, "editionId" | "bookId" | "id"> &
		Partial<Pick<PreparedStory, "title" | "author">>;
	chapter?: ChapterTimeline | undefined;
	autoPlay?: boolean;
	currentOffset?: () => number;
	currentText?: () => string;
	onProgress?: (block: number, offset: number) => void;
	onActiveChange?: (active: boolean, paused: boolean) => void;
	privateReader?: string;
	locale?: NarrationLocale;
	voice?: ReaderVoice | undefined;
	translated?: boolean;
	locateSpeech?: (
		passage: Omit<Passage, "player">,
		signal: AbortSignal,
	) => Promise<{ displayOffset: number; offset: number }>;
	firstBlock?: number;
	currentBlock?: () => number;
	onHeard?: (block: number, ms: number) => void;
	onBlock?: (block: number, offset: number) => void;
}) {
	const highlight = useContext(SpokenDispatch);
	const [passage, setPassage] = useState<Passage | null>(null);
	const [marks] = useState(() =>
		bookmarks(story, account, translated ? locale : undefined, voice),
	);
	const [saved, setSaved] = useState<Bookmark | null>(null);
	const [state, setState] = useState<AudioState>("idle");
	const [elapsed, setElapsed] = useState(0);
	const [duration, setDuration] = useState(0);
	const [cursor, setCursor] = useState<Cursor>();
	const current = useRef<Clip | null>(null);
	const ahead = useRef<Clip | null>(null);
	const speed = useRef(1);
	const paused = useRef(false);
	const [rate, setRate] = useState(1);
	const [failure, setFailure] = useState("Audio unavailable");
	const retry = useRef<Cursor | undefined>(undefined);
	const began = useRef(false);
	const uninterrupted = useRef(false);
	const last = useRef<Bookmark | null>(null);

	const history = useRef<Stamp[]>([]);
	const nextClip = useRef<Cursor | null>(null);
	const persistTime = useRef<(() => void) | null>(null);
	const volume = !!onProgress;
	const listeners = useRef({ onProgress, onBlock, onHeard });
	useLayoutEffect(() => {
		listeners.current = { onProgress, onBlock, onHeard };
	}, [onProgress, onBlock, onHeard]);
	function save(mark: Bookmark | null) {
		last.current = mark;
		setSaved(mark);
		void marks.save(mark).catch(() => {});
	}

	function release() {
		persistTime.current = null;
		current.current?.dispose();
		ahead.current?.dispose();
		current.current = null;
		ahead.current = null;
	}

	function listen(bookmark = saved) {
		history.current = [];
		const block = currentBlock?.() ?? firstBlock ?? 0;
		const segment = segmentAt(
			currentText?.() ?? "",
			currentOffset?.() ?? 0,
			translated,
		);
		const resume =
			bookmark?.block === block && bookmark.segment === segment
				? bookmark
				: undefined;
		void start(
			{
				block,
				segment,
				...(resume?.phrase !== undefined ? { phrase: resume.phrase } : {}),
			},
			resume?.seconds ?? 0,
		);
	}
	const startOnOpen = useEffectEvent((mark: Bookmark | null) => {
		if (began.current) return;
		setSaved(mark);
		if (autoPlay && volume) listen(mark);
	});
	useLayoutEffect(() => {
		let active = true;
		void marks
			.load()
			.then((point) => {
				if (active) startOnOpen(point);
			})
			.catch(() => {
				if (active) startOnOpen(null);
			});
		const leave = () => {
			persistTime.current?.();
			release();
			setState("idle");
		};
		window.addEventListener("pagehide", leave);
		return () => {
			active = false;
			window.removeEventListener("pagehide", leave);
			persistTime.current?.();
			release();
		};
	}, [marks]);

	useLayoutEffect(() => {
		if (!cursor || (state !== "playing" && state !== "paused")) return;
		highlight(passage?.text ? passage : null);
		listeners.current.onBlock?.(cursor.block, passage?.offset ?? 0);
		return () => highlight(null);
	}, [state, cursor, highlight, passage]);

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
		setFailure(current.current?.failure ?? "Audio unavailable");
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

	function advance(
		position: Cursor,
		duration: number,
		next: Cursor,
		offset = 0,
		hold = false,
		depth = 0,
	) {
		if (volume && Number.isFinite(duration))
			history.current.push({ ...position, duration });
		const queued = ahead.current;
		ahead.current = null;
		save({ edition: story.editionId, ...next, seconds: offset });
		void start(next, offset, queued ?? undefined, hold, depth);
	}
	async function start(
		point?: Cursor,
		target: number | { fraction: number } = 0,
		prepared?: Clip,
		hold = false,
		depth = 0,
	) {
		began.current = true;
		retry.current = point;
		release();
		setCursor(point);
		setElapsed(0);
		setDuration(0);
		setState("loading");
		const clip =
			prepared ??
			prepare(
				story.id,
				point,
				privateReader,
				locale,
				translated && typeof target !== "number" ? target.fraction : undefined,
				voice,
			);
		current.current = clip;
		const { player, signal } = clip;
		const result = await clip.ready;
		if (signal.aborted) return;
		if (!result || player.error) return fail();
		const { position, next, passage: source } = result;
		if (translated && locateSpeech) {
			try {
				Object.assign(source, await locateSpeech(source, signal));
			} catch {
				if (!signal.aborted) fail();
				return;
			}
			if (signal.aborted) return;
		}
		nextClip.current = next;
		const first = position.segment === 0 && !position.phrase;
		if (!prepared || first || target !== 0)
			uninterrupted.current = first && target === 0;
		if (source.phraseCount && typeof target !== "number")
			target = {
				fraction: Math.max(
					0,
					target.fraction * source.phraseCount - (position.phrase ?? 0),
				),
			};
		setPassage({ ...source, player });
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
			listeners.current.onProgress?.(position.block, source.offset);
			save({ edition: story.editionId, ...position, seconds });
		}
		function updateTime() {
			setElapsed(player.currentTime);
			if (paused.current || player.paused || player.ended) return;
			const remaining =
				(player.duration - player.currentTime) / player.playbackRate;
			if (next && !ahead.current && remaining > 0 && remaining <= 5)
				ahead.current = prepare(
					story.id,
					next,
					privateReader,
					locale,
					undefined,
					voice,
				);
			if (Math.abs(player.currentTime - (last.current?.seconds ?? 0)) >= 2)
				remember();
		}
		player.addEventListener(
			"playing",
			() => {
				setState("playing");
				persistTime.current = () => {
					if (!player.ended)
						void marks
							.save({
								edition: story.editionId,
								...position,
								seconds: player.currentTime,
							})
							.catch(() => {});
				};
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
					listeners.current.onHeard?.(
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
				advance(position, player.duration, next);
			},
			options,
		);
		updateDuration();
		function launch() {
			// A streamed MP3 can still have infinite duration at loadedmetadata.
			// Only a chapter seek needs the final duration before playback can start.
			if (
				typeof target !== "number" &&
				target.fraction > 0 &&
				(!Number.isFinite(player.duration) || player.duration <= 0)
			) {
				player.addEventListener("durationchange", launch, {
					signal,
					once: true,
				});
				return;
			}
			const offset =
				typeof target === "number"
					? target
					: target.fraction > 0
						? target.fraction * player.duration
						: 0;
			if (
				offset > 0 &&
				Number.isFinite(player.duration) &&
				player.duration > 0
			) {
				// Carry a forward skip across short clips, bounding work for pathological audio.
				if (offset >= player.duration && next && depth > 0 && depth < 8) {
					advance(
						position,
						player.duration,
						next,
						offset - player.duration,
						hold,
						depth + 1,
					);
					return;
				}
				player.currentTime = Math.min(
					offset,
					Math.max(0, player.duration - 0.1),
				);
			} else if (offset > 0) player.currentTime = offset;
			if (offset > 0) setElapsed(player.currentTime);
			if (hold) {
				paused.current = true;
				setState("paused");
				remember();
			} else play(clip);
		}
		if (target !== 0 && !player.readyState)
			player.addEventListener("loadedmetadata", launch, { signal, once: true });
		else launch();
	}

	const active = state === "playing" || state === "paused";
	const engaged = active || state === "loading";
	const isPaused = state === "paused";
	const notifyState = useEffectEvent(() => onActiveChange?.(engaged, isPaused));
	useLayoutEffect(() => {
		notifyState();
	}, [engaged, isPaused]);

	function toggle() {
		const clip = current.current;
		if (!clip) return;
		if (state === "paused") play(clip);
		else {
			paused.current = true;
			clip.player.pause();
		}
	}
	useImperativeHandle(control, () => ({
		pause() {
			if (state === "loading") stop();
			else if (state === "playing") toggle();
		},
	}));
	function changeRate(value: number) {
		speed.current = value;
		setRate(value);
		if (current.current) current.current.player.playbackRate = value;
	}
	function seek(time: number) {
		const player = current.current?.player;
		if (!player || !cursor) return;
		uninterrupted.current = false;
		player.currentTime = time;
		setElapsed(player.currentTime);
		listeners.current.onProgress?.(cursor.block, passage?.offset ?? 0);
		save({ edition: story.editionId, ...cursor, seconds: player.currentTime });
	}
	const timeline =
		engaged && cursor && chapter
			? chapter.locate(
					cursor.block,
					cursor.segment,
					(cursor.phrase ?? 0) * duration + elapsed,
					(passage?.phraseCount ?? 1) * duration,
				)
			: undefined;
	function seekChapter(time: number) {
		if (!cursor || !chapter || !timeline) return;
		const { block, segment, fraction } = chapter.target(time);
		const within =
			fraction * (passage?.phraseCount ?? 1) - (cursor.phrase ?? 0);
		if (
			block === cursor.block &&
			segment === cursor.segment &&
			duration > 0 &&
			within >= 0 &&
			within <= 1
		) {
			seek(Math.min(within * duration, Math.max(0, duration - 0.1)));
			return;
		}
		history.current = [];
		void start({ block, segment }, { fraction }, undefined, isPaused);
	}
	function skip(seconds: number) {
		const player = current.current?.player;
		if (!active || !player || !cursor || !duration) return;
		const hold = state === "paused";
		let target = player.currentTime + seconds;
		if (target < 0 && history.current.length) {
			let previous: Stamp | undefined;
			while (target < 0 && history.current.length) {
				previous = history.current.pop();
				target += previous?.duration ?? 0;
			}
			if (previous) void start(previous, Math.max(0, target), undefined, hold);
		} else if (target >= duration && nextClip.current) {
			advance(cursor, duration, nextClip.current, target - duration, hold, 1);
		} else seek(Math.max(0, Math.min(target, duration - 0.1)));
	}
	const language = narrationLanguages[locale];
	const status =
		state === "loading"
			? "Preparing audio…"
			: state === "failed"
				? failure
				: state === "ended"
					? "End of audiobook"
					: active && cursor
						? (volume ? "" : language + " · ") +
							"¶ " +
							(cursor.block + 1) +
							" · Part " +
							(cursor.segment + 1)
						: "AI narration · " + language;
	if (import.meta.env?.VITE_RIFFLE_CLOUD === "true" && !account)
		return (
			<a className="pill" href="/login" onClick={openLink}>
				Sign in to listen
			</a>
		);
	if (volume)
		return (
			<VolumeAudio
				language={language}
				title={story.title ?? "Riffle"}
				author={story.author ?? ""}
				state={state}
				stop={stop}
				toggle={toggle}
				skip={skip}
				chapterTitle={timeline ? chapter?.title : undefined}
				elapsed={timeline?.elapsed ?? elapsed}
				duration={timeline?.duration ?? duration}
				rate={rate}
				speeds={speeds}
				setRate={changeRate}
				seek={timeline ? seekChapter : seek}
				begin={() => {
					history.current = [];
					void start({ block: 0, segment: 0 });
				}}
				listen={() => listen()}
				retry={() => void start(retry.current)}
				status={status}
			/>
		);
	return (
		<div
			className="book-audio"
			role="group"
			aria-label={"AI audiobook in " + language}
		>
			{active ? (
				<>
					<button type="button" className="pill" onClick={toggle}>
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
							onChange={(e) => seek(e.target.valueAsNumber)}
						/>
						<span>{Math.floor(elapsed)}s</span>
						<select
							aria-label="Audiobook speed"
							value={rate}
							onChange={(e) => changeRate(Number(e.target.value))}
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
					lang={locale === "od" ? "or" : locale}
				>
					{passage.translation || <SpokenWords passage={passage} />}
				</div>
			)}
			<span role="status">{status}</span>
		</div>
	);
}
