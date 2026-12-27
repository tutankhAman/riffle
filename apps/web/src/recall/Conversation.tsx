import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
import { type PreparedStory } from "@riffle/core/catalog";
import {
	conversationQuestion,
	followUp,
	type ConversationLanguage,
} from "@riffle/core/conversation";
import { discoverLanguage } from "@riffle/core/languages";
import { currentData } from "../library/session";
import { useDictation, withDictation } from "./useDictation";
import { startSession } from "./voiceSession";
import "./conversation.css";

const tracks = import.meta.glob<string>("./questions/*.mp3", {
	eager: true,
	query: "?url",
	import: "default",
});

type Props = {
	story: PreparedStory;
	draft: string;
	speak: boolean;
	live: boolean;
	close: () => void;
	applyDraft: (words: string) => void;
	practice: () => void;
};

export default function Conversation({
	story,
	draft,
	speak,
	live,
	close,
	applyDraft,
	practice,
}: Props) {
	const [language, choose] = useState<ConversationLanguage>(() =>
		discoverLanguage(currentData().taste) === "hi" ? "hi" : "en",
	);
	const [detail, ask] = useState(false);
	const [text, change] = useState(draft);
	const [notice, notify] = useState("");
	const [assisted, mark] = useState(false);
	const [playing, play] = useState(false);
	const [call, stage] = useState<"idle" | "connecting" | "live" | "ended">(
		"idle",
	);
	const question =
		conversationQuestion(story.id, story.prompt, language) ?? story.prompt;
	const prompt = detail ? followUp[language] : question;
	const panel = useRef<HTMLDialogElement>(null);
	const player = useRef<HTMLAudioElement>(null);
	const session = useRef<ReturnType<typeof startSession> | null>(null);
	const recording =
		tracks[
			"./questions/" + (detail ? "detail" : story.id) + "-" + language + ".mp3"
		];
	const active = call === "connecting" || call === "live";
	const voice = useDictation(
		!active,
		(words) => change((current) => withDictation(current, words)),
		speak ? { sarvam: language } : { browser: language },
	);
	const locked = active || voice.phase !== "idle";
	const canCall =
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
		const audio = player.current;
		function stop() {
			audio?.pause();
		}
		document.addEventListener("visibilitychange", stop);
		return () => {
			document.removeEventListener("visibilitychange", stop);
			stop();
		};
	}, [recording]);
	function connect() {
		if (locked || session.current || !canCall) return;
		player.current?.pause();
		stage("connecting");
		notify("");
		const before = text.trimEnd();
		session.current = startSession({
			idea: story.id,
			question,
			language,
			listening: () => stage("live"),
			prompt: (line) => ask(line === followUp[language]),
			words: (words) => change([before, words].filter(Boolean).join(" ")),
			practice: () => {
				mark(true);
				practice();
			},
			done: (reason) => {
				stage("ended");
				notify(reason || "Call ended. Review your words before using them.");
				session.current = null;
			},
		});
	}
	return createPortal(
		<dialog
			className="talk-panel"
			aria-label="Talk it through"
			ref={panel}
			onCancel={close}
			onKeyDown={(e) => e.stopPropagation()}
		>
			<header>
				<span>Talk it through</span>
				<select
					aria-label="Conversation language"
					disabled={locked}
					value={language}
					onChange={(e) => {
						player.current?.pause();
						play(false);
						choose(e.currentTarget.value === "hi" ? "hi" : "en");
					}}
				>
					<option value="en">English</option>
					<option value="hi">हिन्दी</option>
				</select>
				<button type="button" aria-label="Close conversation" onClick={close}>
					<X />
				</button>
			</header>
			<small>
				{story.title} · {detail ? "Follow-up" : "Question"}
			</small>
			<p className="talk-prompt" aria-live="polite" lang={language}>
				{prompt}
			</p>
			{recording && !active && (
				<>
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
									if (err.name !== "AbortError")
										notify("Recording unavailable. Read the question above.");
								});
						}}
					>
						{playing ? <Pause /> : <Play />}
						{playing ? "Pause" : detail ? "Hear follow-up" : "Hear question"}
					</button>
				</>
			)}
			{canCall && call === "idle" && !detail && (
				<div className="talk-call">
					<small>
						A live call shares your microphone and this question with Sarvam for
						up to one minute. Sarvam may retain audio and transcripts in its
						call logs. Riffle saves neither.
					</small>
					<button
						className="talk-button"
						type="button"
						disabled={locked}
						onClick={connect}
					>
						<Phone /> Start voice call
					</button>
				</div>
			)}
			<label htmlFor="talk-draft">Your words</label>
			<textarea
				id="talk-draft"
				readOnly={locked}
				ref={voice.field}
				value={withDictation(text, voice.preview)}
				dir="auto"
				rows={4}
				maxLength={2000}
				placeholder={
					active ? "Your words will appear here…" : "What do you remember?"
				}
				onChange={(e) => change(e.currentTarget.value)}
			/>
			{active ? (
				<button
					className="talk-end"
					type="button"
					onClick={() => session.current?.end()}
				>
					<PhoneOff />
					End call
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
									<Mic /> Dictate
								</button>
								<small>{voice.disclosure}</small>
							</>
						) : (
							<>
								<button type="button" onClick={voice.cancel}>
									Cancel
								</button>
								{voice.phase === "recording" && (
									<button type="button" onClick={voice.stop}>
										<Square />
										Stop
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
						? "Connecting…"
						: "Call in progress · Up to 60 seconds"
					: {
							idle: voice.notice || notice,
							requesting: "Waiting for microphone access…",
							recording: "Recording… Stops after 28 seconds.",
							transcribing: voice.processing,
						}[voice.phase]}
			</small>
			{text.length > 2000 && (
				<p role="alert">Shorten your draft to 2,000 characters.</p>
			)}
			{assisted ? (
				<small>
					Practice only. This won’t count toward your recall results.
				</small>
			) : (
				<small>Your draft is editable. Nothing is submitted here.</small>
			)}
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
						One more question
					</button>
				)}
				<button
					type="button"
					className="talk-button"
					disabled={locked || !text.trim() || text.length > 2000}
					onClick={() => applyDraft(text.trim())}
				>
					Use draft <ArrowRight />
				</button>
			</footer>
		</dialog>,
		document.body,
	);
}
