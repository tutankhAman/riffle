import type { PreparedStory } from "@riffle/core/catalog";
import {
	type ConversationLanguage,
	conversationQuestion,
	followUp,
} from "@riffle/core/conversation";
import { discoverLanguage, languageTag } from "@riffle/core/languages";
import {
	ArrowRight,
	Mic,
	Pause,
	Phone,
	PhoneOff,
	Play,
	Square,
	X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSession } from "../library/session";
import { publishedAudio } from "../publishedAudio";
import { conversationCopy } from "./conversationCopy";
import { recallCopy } from "./copy";
import { dictationCopy } from "./dictationCopy";
import { useDictation, withDictation } from "./useDictation";
import { startSession } from "./voiceSession";
import "./conversation.css";

type Props = {
	question: string;
	story: PreparedStory;
	draft: string;
	speak: boolean;
	live: boolean;
	close: () => void;
	applyDraft: (words: string) => void;
	practice: () => void;
};

export default function Conversation({
	question: localizedQuestion,
	story,
	draft,
	speak,
	live,
	close,
	applyDraft,
	practice,
}: Props) {
	const locale = discoverLanguage(useSession().data.taste);
	const copy = conversationCopy[locale];
	const labels = recallCopy[locale];
	// Calls and published recordings must use the exact reviewed prompt.
	const [selected, choose] = useState<ConversationLanguage>();
	const language = selected ?? locale;
	const reviewed =
		language === "en" || language === "hi" ? language : undefined;
	const [detail, ask] = useState(false);
	const [text, change] = useState(draft);
	const [notice, notify] = useState("");
	const [assisted, mark] = useState(false);
	const [playing, play] = useState(false);
	const [call, stage] = useState<"idle" | "connecting" | "live" | "ended">(
		"idle",
	);
	const question = reviewed
		? (conversationQuestion(story.id, story.prompt, reviewed) ?? story.prompt)
		: localizedQuestion;
	const prompt = detail
		? reviewed
			? followUp[reviewed]
			: copy.followUp
		: question;
	const panel = useRef<HTMLDialogElement>(null);
	const player = useRef<HTMLAudioElement>(null);
	const session = useRef<ReturnType<typeof startSession> | null>(null);
	const recording =
		reviewed &&
		publishedAudio(
			"questions",
			(detail ? "detail" : story.id) + "-" + language + ".mp3",
		);
	const active = call === "connecting" || call === "live";
	const voice = useDictation(
		!active,
		(words) => change((current) => withDictation(current, words)),
		speak ? { sarvam: language } : { browser: language },
		locale,
	);
	const locked = active || voice.phase !== "idle";
	const canCall =
		!!reviewed &&
		live &&
		!!navigator.mediaDevices?.getUserMedia &&
		typeof AudioWorkletNode !== "undefined";
	useLayoutEffect(() => {
		const dialog = panel.current;
		dialog?.showModal();
		return () => {
			dialog?.close();
			session.current?.cancel();
			session.current = null;
		};
	}, []);
	useEffect(() => {
		if (!recording || active) return;
		const audio = player.current;
		function stop() {
			audio?.pause();
		}
		document.addEventListener("visibilitychange", stop);
		return () => {
			document.removeEventListener("visibilitychange", stop);
			stop();
		};
	}, [recording, active]);
	function connect() {
		if (!reviewed || locked || session.current || !canCall) return;
		player.current?.pause();
		stage("connecting");
		notify("");
		const before = text.trimEnd();
		session.current = startSession({
			idea: story.id,
			question,
			language: reviewed,
			notices: {
				...copy,
				blocked: dictationCopy[locale].blocked,
				expired: labels.expired,
			},
			listening: () => stage("live"),
			prompt: (line) => ask(line === followUp[reviewed]),
			words: (words) => change([before, words].filter(Boolean).join(" ")),
			practice: () => {
				mark(true);
				practice();
			},
			done: (reason) => {
				stage("ended");
				notify(reason || copy.ended);
				session.current = null;
			},
		});
	}
	return createPortal(
		<dialog
			lang={languageTag(locale)}
			className="talk-panel"
			aria-label={labels.talk}
			ref={panel}
			onCancel={close}
			onKeyDown={(e) => e.stopPropagation()}
		>
			<header>
				<span>{labels.talk}</span>
				<select
					aria-label={copy.language}
					disabled={locked}
					value={language}
					onChange={(e) => {
						player.current?.pause();
						play(false);
						const value = e.currentTarget.value;
						choose(value === "hi" || value === "en" ? value : undefined);
					}}
				>
					{locale !== "hi" && locale !== "en" && (
						<option value={locale}>
							{new Intl.DisplayNames([languageTag(locale)], {
								type: "language",
							}).of(languageTag(locale))}
						</option>
					)}
					<option value="en" lang="en">
						English
					</option>
					<option value="hi" lang="hi">
						हिन्दी
					</option>
				</select>
				<button type="button" aria-label={copy.close} onClick={close}>
					<X />
				</button>
			</header>
			<small>
				{story.title} · {detail ? copy.detail : copy.question}
			</small>
			<p
				className="talk-prompt"
				aria-live="polite"
				lang={languageTag(
					!detail && !reviewed && question === story.prompt ? "en" : language,
				)}
			>
				{prompt}
			</p>
			{recording && !active && (
				<>
					{/* biome-ignore lint/a11y/useMediaCaption: The complete spoken prompt is displayed immediately above the player. */}
					<audio
						key={recording}
						ref={player}
						preload="none"
						src={recording}
						onPlay={() => play(true)}
						onPause={() => play(false)}
						onEnded={() => play(false)}
					/>
					<button
						className="talk-play"
						type="button"
						disabled={locked}
						onClick={() => {
							const audio = player.current;
							if (!audio) return;
							if (!audio.paused) audio.pause();
							else
								void audio.play().catch((err) => {
									if (err.name !== "AbortError") notify(copy.audioFail);
								});
						}}
					>
						{playing ? <Pause /> : <Play />}
						{playing
							? copy.pause
							: detail
								? copy.hearDetail
								: copy.hearQuestion}
					</button>
				</>
			)}
			{canCall && call === "idle" && !detail && (
				<div className="talk-call">
					<small>{copy.privacy}</small>
					<button
						className="talk-button"
						type="button"
						disabled={locked}
						onClick={connect}
					>
						<Phone /> {copy.start}
					</button>
				</div>
			)}
			<label htmlFor="talk-draft">{copy.words}</label>
			<textarea
				id="talk-draft"
				readOnly={locked}
				ref={voice.field}
				value={withDictation(text, voice.preview)}
				dir="auto"
				rows={4}
				maxLength={2000}
				placeholder={active ? copy.active : copy.placeholder}
				onChange={(e) => change(e.currentTarget.value)}
			/>
			{active ? (
				<button
					className="talk-end"
					type="button"
					onClick={() => session.current?.end()}
				>
					<PhoneOff />
					{copy.end}
				</button>
			) : (
				voice.available && (
					<div className="talk-record">
						{voice.phase === "idle" ? (
							<>
								<button
									type="button"
									onClick={() => {
										player.current?.pause();
										notify("");
										void voice.start();
									}}
								>
									<Mic /> {labels.dictate}
								</button>
								<small>{voice.disclosure}</small>
							</>
						) : (
							<>
								<button type="button" onClick={voice.cancel}>
									{labels.cancel}
								</button>
								{voice.phase === "recording" && (
									<button type="button" onClick={voice.stop}>
										<Square />
										{labels.stop}
									</button>
								)}
							</>
						)}
					</div>
				)
			)}
			<small role="status">
				{active
					? call === "connecting"
						? copy.connecting
						: copy.live
					: {
							idle: voice.notice || notice,
							requesting: labels.requesting,
							recording: labels.recording,
							transcribing: voice.processing,
						}[voice.phase]}
			</small>
			{text.length > 2000 && (
				<p role="alert">{labels.tooLong.replace("{limit}", "2000")}</p>
			)}
			{assisted ? <small>{copy.practice}</small> : <small>{copy.edit}</small>}
			<footer>
				{!detail && !active && (
					<button
						type="button"
						disabled={locked || !text.trim()}
						onClick={() => {
							player.current?.pause();
							play(false);
							ask(true);
						}}
					>
						{copy.more}
					</button>
				)}
				<button
					type="button"
					className="talk-button"
					disabled={locked || !text.trim() || text.length > 2000}
					onClick={() => applyDraft(text.trim())}
				>
					{copy.useDraft} <ArrowRight />
				</button>
			</footer>
		</dialog>,
		document.body,
	);
}
