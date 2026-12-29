import {
	isNarrationLocale,
	narrationLanguages,
	narrationLocales,
	languageTag,
	type NarrationLocale,
} from "@riffle/core/languages";
import { picoCopy } from "./copy";
import {
	useEffect,
	useLayoutEffect,
	useEffectEvent,
	useRef,
	useState,
	type RefObject,
} from "react";
import {
	ArrowUp,
	BookOpen,
	ChevronRight,
	ChevronDown,
	AudioLines,
	Mic,
	Square,
	X,
	Quote,
} from "lucide-react";
import { account } from "../account/port";
import type { ReadingBook } from "../reader/bookmark";
import type { WindowData } from "../reader/useBook";
import { startSession } from "../recall/voiceSession";
import { readReply, readingFocus, type Focus, type Reference } from "./context";
import { PicoMark, useReaderPose, type Pose } from "./PicoMark";
import { usePanelMotion, usePillMotion } from "./motion";
import "./pico.css";

type Props = {
	language: NarrationLocale;
	story: ReadingBook;
	article: RefObject<HTMLElement | null>;
	data: WindowData | undefined;
	quiet: boolean;
	narrating: boolean;
	touring: boolean;
	pause: () => void;
	jump: (n: number) => void;
};
type Message = {
	role: "user" | "bot";
	text: string;
	partial?: boolean;
	refs?: Reference[];
};
type Features = {
	voiceBudget?: boolean;
	guest: boolean;
	text: boolean;
	voice: boolean;
};
const invitations = ["Recap so far?", "Any questions?", "Talk to Pico"];

function useInvitation(ready: boolean, paused: boolean, touring: boolean) {
	const [phrase, show] = useState("");
	const [muted, mute] = useState(false);
	// The tour already introduces Pico. Leave the reader in peace until the next interval.
	const started = useRef(touring);
	const index = useRef(0);
	useEffect(() => {
		if (!ready || muted || paused) {
			show("");
			return;
		}
		let fade = 0;
		function hide() {
			show("");
			window.clearTimeout(fade);
		}
		function invite() {
			if (
				document.hidden ||
				document.querySelector(
					"dialog[open],.volume [aria-expanded=true],.selection-actions,.volume-return",
				) ||
				window.getSelection()?.isCollapsed === false
			)
				return;
			show(invitations[index.current++ % invitations.length]!);
			fade = window.setTimeout(hide, 7500);
		}
		const first = started.current
			? 0
			: window.setTimeout(() => {
					started.current = true;
					invite();
				}, 650);
		const repeat = window.setInterval(invite, 180000);
		function selection() {
			if (window.getSelection()?.isCollapsed === false) hide();
		}
		document.addEventListener("selectionchange", selection);
		document.addEventListener("visibilitychange", hide);
		return () => {
			window.clearInterval(repeat);
			window.clearTimeout(first);
			window.clearTimeout(fade);
			document.removeEventListener("selectionchange", selection);
			document.removeEventListener("visibilitychange", hide);
		};
	}, [ready, paused, muted]);
	return { phrase, dismiss: () => mute(true) };
}

export function Pico({
	language,
	story,
	article,
	data,
	pause,
	jump,
	quiet,
	narrating,
	touring,
}: Props) {
	const [focus, set] = useState<Focus>();
	const [leaving, leave] = useState(false);
	const motion = usePanelMotion();
	const surface = usePillMotion();
	const [revision, renew] = useState(0);
	const trigger = useRef<HTMLButtonElement>(null);
	const saved = useRef<Focus | undefined>(undefined);
	const { phrase, dismiss } = useInvitation(
		!!data,
		quiet || narrating || touring || !!focus,
		touring,
	);
	const pose = useReaderPose(
		article,
		!!focus || !!phrase || narrating || touring,
	);
	function capture() {
		return article.current && data
			? readingFocus(article.current, data)
			: undefined;
	}
	function open(point = capture()) {
		if (!point) return;
		motion.prepare();
		renew((n) => n + 1);
		leave(false);
		pause();
		dismiss();
		window.getSelection()?.removeAllRanges();
		set(point);
	}
	if (!data) return null;
	return (
		<>
			<div className="pico-float" inert={quiet || (!!focus && !leaving)}>
				<span className="pico-glass" ref={surface} aria-hidden="true" />
				{phrase && !focus && (
					<div className="pico-invite" key={phrase}>
						<button type="button" onClick={() => open()}>
							{language === "en" ? phrase : picoCopy[language].invite}
						</button>
						<button
							type="button"
							aria-label="Dismiss Pico prompts"
							title="Hide prompts for this reading session"
							onClick={() => {
								dismiss();
								trigger.current?.focus({ preventScroll: true });
							}}
						>
							<X size={15} />
						</button>
					</div>
				)}
				<button
					className="pico-trigger"
					type="button"
					aria-label="Ask Pico"
					aria-haspopup="dialog"
					title="Ask Pico"
					ref={trigger}
					onPointerDown={() => {
						saved.current = capture();
					}}
					onMouseDown={(e) => e.preventDefault()}
					onClick={(e) => {
						open(e.detail ? saved.current : undefined);
						saved.current = undefined;
					}}
				>
					<PicoMark pose={pose === "listening" ? "scholar" : pose} />
					<span className="pico-name">Ask Pico</span>
				</button>
			</div>
			{focus && (
				<Chat
					language={language}
					key={story.editionId + revision}
					enter={motion.enter}
					story={story}
					focus={focus}
					close={(panel) => {
						leave(true);
						motion.exit(panel, () => set(undefined));
						requestAnimationFrame(() =>
							trigger.current?.focus({ preventScroll: true }),
						);
					}}
					jump={jump}
				/>
			)}
		</>
	);
}

function Chat({
	language: readerLanguage,
	story,
	focus,
	enter,
	close: dismiss,
	jump,
}: {
	story: ReadingBook;
	focus: Focus;
	enter: (panel: HTMLDialogElement) => Animation;
	close: (panel: HTMLDialogElement) => void;
	jump: Props["jump"];
	language: NarrationLocale;
}) {
	const panel = useRef<HTMLDialogElement>(null);
	const mask = useRef<SVGFEFloodElement>(null);
	const log = useRef<HTMLDivElement>(null);

	const pinned = useRef(true);
	const request = useRef<AbortController | null>(null);
	const session = useRef<ReturnType<typeof startSession> | null>(null);
	const [language, choose] = useState(readerLanguage);
	const [features, configure] = useState<Features>();
	const [messages, set] = useState<Message[]>([]);
	const [preview, showPreview] = useState("");
	const [draft, edit] = useState("");
	const [notice, notify] = useState("");
	const [sending, busy] = useState(false);
	const [voice, stage] = useState<"idle" | "ready" | "connecting" | "live">(
		focus.selection || "owner" in story ? "idle" : "ready",
	);
	const [speaking, speak] = useState(false);
	const [replying, reply] = useState(false);
	const imported = "owner" in story;
	const [consent, allow] = useState(false);
	const drag = useRef<number | null>(null);
	const live = voice === "live" || voice === "connecting";
	const allowed =
		(!imported || consent) && !!(account?.owner || features?.guest);
	function history() {
		const turns: { question: string; answer: string }[] = [];
		for (let i = messages.length - 1; i > 0 && turns.length < 2; i--) {
			const answer = messages[i]!,
				question = messages[i - 1]!;
			if (
				answer.role === "bot" &&
				question.role === "user" &&
				!answer.partial &&
				!question.partial &&
				answer.text
			)
				turns.unshift({
					question: question.text.slice(0, 600),
					answer: answer.text.slice(0, 1200),
				});
		}
		return turns;
	}
	function close() {
		const dialog = panel.current;
		if (!dialog?.open) return;
		request.current?.abort();
		session.current?.cancel();
		dismiss(dialog);
	}
	const animateEntry = useEffectEvent(enter);
	const copy = picoCopy[language];
	useLayoutEffect(() => {
		const dialog = panel.current!;
		dialog.showModal();
		dialog.querySelector("h2")?.focus({ preventScroll: true });
		const viewport = window.visualViewport;
		function resize() {
			if (viewport) {
				dialog.style.setProperty("--pico-height", viewport.height + "px");
				dialog.style.setProperty(
					"--pico-bottom",
					Math.max(
						0,
						window.innerHeight - viewport.height - viewport.offsetTop,
					) + "px",
				);
			}
			// Safari can omit backdrop-filter on top-layer dialogs. Limit its
			// fallback to the sheet, leaving the rest of the book sharp.
			if (
				mask.current &&
				CSS.supports("-webkit-backdrop-filter", "blur(1px)")
			) {
				const bounds = dialog.getBoundingClientRect();
				mask.current.setAttribute("x", String(bounds.left));
				mask.current.setAttribute("y", String(bounds.top));
				mask.current.setAttribute("width", String(bounds.width));
				mask.current.setAttribute("height", String(bounds.height));
			}
		}
		resize();
		const entrance = animateEntry(dialog);
		entrance.onfinish = resize;
		window.addEventListener("resize", resize);
		viewport?.addEventListener("resize", resize);
		viewport?.addEventListener("scroll", resize);
		return () => {
			entrance.onfinish = null;
			window.removeEventListener("resize", resize);
			viewport?.removeEventListener("resize", resize);
			viewport?.removeEventListener("scroll", resize);
			request.current?.abort();
			session.current?.cancel();
			dialog.close();
		};
	}, []);
	useEffect(() => {
		const controller = new AbortController();
		void fetch("/v1/pico/features", {
			signal: controller.signal,
			cache: "no-store",
		})
			.then((r) => r.json())
			.then((data: Features) => {
				if (controller.signal.aborted) return;
				configure(data);
				if (!data.voice) stage("idle");
			})
			.catch(() => {
				if (!controller.signal.aborted)
					notify("Pico is offline. Reopen to try again.");
			});
		return () => controller.abort();
	}, []);
	useLayoutEffect(() => {
		if ((messages.length || preview) && pinned.current && log.current)
			log.current.scrollTop = log.current.scrollHeight;
	}, [messages, voice, notice, preview]);
	function post(question: string, call: boolean, signal: AbortSignal) {
		const owner = account?.owner;
		if (imported && (!consent || story.owner !== owner)) throw Error();
		return fetch("/v1/pico", {
			method: "POST",
			signal,
			cache: "no-store",
			redirect: "error",
			headers: {
				"content-type": "application/json",
				...(owner ? { "x-reader": owner } : {}),
				...(imported ? { "x-pico-consent": "sarvam" } : {}),
			},
			body: JSON.stringify({
				edition: story.editionId,
				idea: story.id,
				privateBook: imported,
				block: focus.block,
				end: focus.end,
				selection: focus.selection,
				question,
				history: history(),
				language,
				voice: call,
			}),
		});
	}
	async function send(text: string) {
		const question = text.trim();
		if (
			!question ||
			sending ||
			request.current ||
			!allowed ||
			!features?.text ||
			voice !== "idle"
		)
			return;
		pinned.current = true;
		const controller = new AbortController();
		request.current = controller;
		const { signal } = controller;
		edit("");
		busy(true);
		notify("");
		const submitted: Message = { role: "user", text: question };
		const before = [...messages, submitted];
		function render(text: string, refs: Reference[] = []) {
			if (!signal.aborted) set([...before, { role: "bot", text, refs }]);
		}
		render("");
		try {
			const response = await post(question, false, signal);
			if (!response.ok) throw Error(String(response.status));
			const result = await readReply(response, render);
			if (signal.aborted) return;
			render(result.answer, result.sources);
		} catch (error) {
			if (!signal.aborted) {
				// Drop just this question and its partial answer, keeping earlier turns.
				set((current) =>
					current.at(-2) === submitted ? current.slice(0, -2) : current,
				);
				edit(question);
				notify(
					error instanceof Error && error.message === "402"
						? "Reading allowance reached. Your question is still here."
						: error instanceof Error && error.message === "429"
							? "Give Pico a moment, then retry."
							: "Pico couldn’t reply. Your question is saved here to retry.",
				);
			}
		} finally {
			if (request.current === controller) {
				request.current = null;
				busy(false);
			}
		}
	}
	function call() {
		if (!allowed || session.current || !features?.voice) return;
		notify("");
		stage("connecting");
		pinned.current = true;
		session.current = startSession({
			pico: true,
			language,
			request: (signal) => post("", true, signal),
			listening: () => stage("live"),
			speaking: speak,
			replying: reply,
			preview: showPreview,
			transcript: (role, text, replace, partial = false) =>
				set((old) => [
					...(replace && old.at(-1)?.role === role ? old.slice(0, -1) : old),
					{ role, text, partial },
				]),
			done: (reason) => {
				session.current = null;
				showPreview("");
				stage((current) =>
					current === "connecting" && reason && features.text
						? "idle"
						: "ready",
				);
				speak(false);
				reply(false);
				notify(reason || "Call ended.");
			},
		});
	}
	function chatPose(): Pose {
		if (voice === "connecting") return "thinking";
		if (live) return speaking ? "speaking" : "listening";
		const last = messages.at(-1);
		if (sending) return last?.text ? "speaking" : "thinking";
		if (draft || notice) return "listening";
		if (last?.role === "bot") {
			// Pico cites only passages up to the current reading position.
			if (
				/\b(spoilers?|what happens next|how does .+ end|who dies)\b/i.test(
					messages.at(-2)?.text ?? "",
				)
			)
				return "shhh";
			return last.refs?.length ? "eureka" : "speaking";
		}
		return focus.selection ? "scholar" : "listening";
	}
	const status =
		voice === "connecting"
			? "Connecting…"
			: speaking
				? "Pico is speaking…"
				: replying
					? "Pico is replying…"
					: "Listening…";
	const firstSound = live && !messages.length && !preview;
	const unavailable =
		features &&
		(!features.guest && !account?.owner
			? "Sign in to talk to Pico."
			: !features.text && !features.voice
				? "Pico is unavailable on this server."
				: "");
	return (
		<>
			<svg
				width="0"
				height="0"
				style={{ position: "absolute" }}
				aria-hidden="true"
			>
				<filter id="pico-frost" colorInterpolationFilters="sRGB">
					<feFlood ref={mask} result="sheet" />
					<feComposite
						in="SourceGraphic"
						in2="sheet"
						operator="out"
						result="page"
					/>
					<feGaussianBlur in="SourceGraphic" stdDeviation="13" result="blur" />
					<feComposite in="blur" in2="sheet" operator="in" result="glass" />
					<feMerge>
						<feMergeNode in="page" />
						<feMergeNode in="glass" />
					</feMerge>
				</filter>
			</svg>
			<dialog
				ref={panel}
				className="pico-panel"
				aria-label="Ask Pico"
				onCancel={(e) => {
					e.preventDefault();
					close();
				}}
				onKeyDown={(e) => e.stopPropagation()}
				onClick={(e) => {
					if (e.target !== panel.current) return;
					const r = panel.current.getBoundingClientRect();
					if (
						e.clientX < r.left ||
						e.clientX > r.right ||
						e.clientY < r.top ||
						e.clientY > r.bottom
					)
						close();
				}}
			>
				<div
					className="pico-grip"
					aria-hidden="true"
					onPointerDown={(e) => {
						drag.current = e.clientY;
						e.currentTarget.setPointerCapture(e.pointerId);
					}}
					onPointerCancel={() => {
						drag.current = null;
					}}
					onPointerUp={(e) => {
						if (drag.current !== null && e.clientY - drag.current > 56) close();
						drag.current = null;
					}}
				/>
				<header>
					<PicoMark pose={chatPose()} />
					<h2 tabIndex={-1}>Pico</h2>
					<div
						className="pico-modes"
						role="group"
						aria-label="Conversation mode"
					>
						<button
							type="button"
							aria-pressed={voice !== "idle"}
							disabled={live || sending || !features?.voice}
							onClick={() => stage("ready")}
						>
							Voice
						</button>
						<button
							type="button"
							aria-pressed={voice === "idle"}
							disabled={live || !features?.text}
							onClick={() => stage("idle")}
						>
							Text
						</button>
					</div>
					<button
						type="button"
						className="volume-icon"
						aria-label="Close Pico"
						onClick={close}
					>
						<X size={20} />
					</button>
				</header>
				<div
					ref={log}
					className="pico-log"
					role="log"
					aria-live="polite"
					aria-busy={sending}
					onScroll={(e) => {
						const el = e.currentTarget;
						el.toggleAttribute("data-scrolled", el.scrollTop > 2);
						pinned.current =
							el.scrollHeight - el.scrollTop - el.clientHeight < 48;
					}}
				>
					{focus.selection && (
						<blockquote>
							<Quote size={15} />
							<span>{focus.selection}</span>
						</blockquote>
					)}
					{firstSound && (
						<div className="pico-welcome" role="status">
							<h3>{status}</h3>
							<p className="pico-listening-hint" lang={languageTag(language)}>
								{copy.hint}
							</p>
						</div>
					)}
					{!messages.length && !live && (
						<div className="pico-welcome" lang={languageTag(language)}>
							<h3>
								{language === "en" && focus.selection
									? "Let’s unpack this line."
									: copy.title}
							</h3>
							{voice === "idle" && (
								<>
									<p>{copy.hint}</p>
									{copy.prompts.map((q) => (
										<button
											type="button"
											key={q}
											disabled={!allowed || !features?.text}
											onClick={() => void send(q)}
										>
											{q}
											<ChevronRight size={16} />
										</button>
									))}
								</>
							)}
						</div>
					)}
					{messages.map((m, i) => (
						<div className={"pico-turn " + m.role} key={i}>
							<span className="pico-speaker">
								{m.role === "bot" ? "Pico" : "You"}
							</span>
							<p dir="auto">
								{m.text || <span className="pico-wait">Reading…</span>}
							</p>
							{m.refs?.map((ref) => (
								<button
									key={ref.ordinal}
									type="button"
									className="pico-source"
									onClick={() => {
										close();
										jump(ref.ordinal);
									}}
								>
									<BookOpen size={14} />
									{ref.chapter} · ¶ {ref.ordinal + 1}
								</button>
							))}
						</div>
					))}
					{preview && (
						<div className="pico-turn user" dir="auto">
							{preview}
						</div>
					)}
				</div>
				<footer>
					{live && !firstSound && (
						<div className="pico-state" role="status">
							<AudioLines size={18} />
							{status}
						</div>
					)}
					<div className="pico-context">
						<div
							className="pico-anchor"
							title={story.title + " · ¶ " + (focus.block + 1)}
						>
							<BookOpen size={16} />
							<span>{focus.chapter || "Current passage"}</span>
						</div>
						<label className="pico-lang">
							<select
								aria-label="Pico language"
								value={language}
								disabled={live || sending}
								onChange={(e) => {
									const code = e.currentTarget.value;
									if (isNarrationLocale(code)) choose(code);
								}}
							>
								{narrationLocales.map((code) => (
									<option value={code} key={code}>
										{narrationLanguages[code]}
									</option>
								))}
							</select>
							<ChevronDown size={14} aria-hidden="true" />
						</label>
					</div>
					{imported && !consent && (
						<label className="pico-consent">
							<input
								type="checkbox"
								onChange={(e) => allow(e.target.checked)}
							/>
							Share this book’s title, author and relevant excerpts with Sarvam
							for this chat.
						</label>
					)}
					<div role="status" className="pico-notice">
						{unavailable || notice}
					</div>
					{voice === "idle" ? (
						<>
							<form
								onSubmit={(e) => {
									e.preventDefault();
									void send(draft);
								}}
							>
								<textarea
									aria-label="Message Pico"
									rows={1}
									placeholder={copy.placeholder}
									lang={languageTag(language)}
									maxLength={600}
									value={draft}
									readOnly={sending}
									onChange={(e) => edit(e.target.value)}
									onKeyDown={(e) => {
										if (
											e.key === "Enter" &&
											!e.shiftKey &&
											!e.nativeEvent.isComposing
										) {
											e.preventDefault();
											void send(draft);
										}
									}}
								/>
								{sending ? (
									<button
										type="button"
										aria-label="Stop response"
										onClick={() => {
											request.current?.abort();
											request.current = null;
											busy(false);
											set((old) => (old.at(-1)?.text ? old : old.slice(0, -1)));
											notify("Response stopped.");
										}}
									>
										<Square size={16} fill="currentColor" />
									</button>
								) : (
									<button
										type="submit"
										aria-label="Send message"
										disabled={!draft.trim() || !allowed || !features?.text}
									>
										<ArrowUp size={20} />
									</button>
								)}
							</form>
							{features && !features.voice && (
								<small>
									{features.voiceBudget
										? "Voice allowance reached · You can still type"
										: "Voice unavailable · Text with Pico"}
								</small>
							)}
						</>
					) : voice === "ready" ? (
						<>
							<button
								className="pico-action"
								type="button"
								disabled={!allowed || !features?.voice}
								onClick={call}
								aria-describedby="pico-disclosure"
							>
								<Mic size={19} /> Start talking
							</button>
							<small id="pico-disclosure">
								Sarvam receives book excerpts and may retain call audio and
								transcripts. Calls end after a minute of silence.
							</small>
						</>
					) : (
						<button
							type="button"
							className="pico-action"
							onClick={() => session.current?.end()}
						>
							<Square size={14} fill="currentColor" /> End conversation
						</button>
					)}
				</footer>
			</dialog>
		</>
	);
}
