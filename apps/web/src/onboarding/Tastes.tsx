import {
	discoverLanguage,
	languagePreference,
	narrationLocales,
	narrationLanguages,
} from "@riffle/core/languages";
import { ArrowRight, Check } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { Story } from "@riffle/core/catalog";
import type { Taste } from "@riffle/core/library";
import { prepared, type AccountPort } from "../account/port";
import { ProfilePhoto } from "../account/ProfilePhoto";
import tabby from "../account/sleeping-tabby.webp";
import { openLink } from "../navigation";
import { loadStyles, palettes, storeStyles } from "../reader/readingStyles";
import { useMedia } from "../useMedia";
import { Genres } from "./Genres";
import "./setup.css";

const papers = [
	"Light",
	"Paper",
	"Sepia",
	"Mist",
	"Midnight",
	"Black",
] as const;
type Props = {
	taste: Taste;
	stories: readonly Story[];
	apply: (taste: Taste, options: { merge: boolean; skip: boolean }) => void;
	first: boolean;
	welcome?: boolean;
	reader?: AccountPort | undefined;
	guestLibrary?: boolean;
	error?: string;
	busy?: boolean;
};

export function Tastes({
	taste,
	stories,
	apply,
	first,
	welcome = false,
	reader,
	guestLibrary,
	busy,
	error,
}: Props) {
	const [draft, edit] = useState(taste);
	const [sample, next] = useState(-1);
	const [merge, setMerge] = useState(false);
	const [uploading, setUploading] = useState(false);
	const wide = useMedia("(min-width: 900px)");
	const layout = wide ? "wide" : "narrow";
	const [themes, setThemes] = useState(() => ({
		wide: loadStyles(true).prefs.theme,
		narrow: loadStyles(false).prefs.theme,
	}));
	const paper = themes[layout];
	const [failedLayout, warn] = useState<typeof layout>();
	const storageError = failedLayout === layout;
	const examples = stories.slice(0, 3);
	const current = examples[sample];
	const heading = useRef<HTMLHeadingElement>(null);
	useLayoutEffect(() => {
		if (!welcome) return;
		window.scrollTo(0, 0);
		document.title = "Welcome · Riffle";
		heading.current?.focus({ preventScroll: true });
	}, [welcome]);
	function rate(liked: boolean) {
		if (!current) return;
		const samples = draft.samples.filter((id) => id !== current.id);
		if (liked) samples.push(current.id);
		edit({ ...draft, samples });
		next(sample + 1);
	}
	function finish() {
		if (!storageError) {
			const styles = loadStyles(wide);
			if (paper !== styles.prefs.theme) {
				try {
					storeStyles(wide, {
						...styles,
						prefs: { ...styles.prefs, theme: paper },
					});
				} catch {
					warn(layout);
					return;
				}
			}
		}
		apply({ ...draft, introduced: true }, { merge, skip: false });
	}
	return (
		<div className="reader-setup" data-welcome={welcome}>
			<header className="setup-heading">
				<h1 ref={heading} tabIndex={-1}>
					{welcome
						? "Let’s get you started"
						: first
							? "Choose your interests"
							: "Reading interests"}
				</h1>
				<img src={tabby} width="448" height="448" alt="" draggable={false} />
			</header>
			{reader && (
				<section className="setup-photo">
					<h2>
						Profile photo <span>Optional</span>
					</h2>
					<ProfilePhoto reader={reader} onBusy={setUploading} />
				</section>
			)}
			<Genres
				value={draft.genres}
				change={(genres) => edit({ ...draft, genres })}
			/>
			<section className="setup-options">
				{!prepared && (
					<div>
						<h2>Discover language</h2>
						<div
							className="setup-switch"
							role="group"
							aria-label="Discover language"
						>
							{narrationLocales.slice(0, 2).map((code) => (
								<button
									type="button"
									key={code}
									aria-pressed={discoverLanguage(draft) === code}
									onClick={() =>
										edit({
											...draft,
											discoverLocale: code,
											hindi: code === "hi",
											narrateHindi: first ? code === "hi" : draft.narrateHindi,
										})
									}
								>
									{narrationLanguages[code]}
								</button>
							))}
						</div>
					</div>
				)}
				<div>
					<h2>Discover text size</h2>
					<div
						className="setup-switch"
						role="group"
						aria-label="Discover text size"
					>
						{["Standard", "Large"].map((size, i) => (
							<button
								key={size}
								type="button"
								aria-pressed={draft.large === (i === 1)}
								onClick={() => edit({ ...draft, large: i === 1 })}
							>
								{size}
							</button>
						))}
					</div>
				</div>
			</section>
			<section className="setup-language">
				<h2>{prepared ? "Reading language" : "Narration language"}</h2>
				<p>
					{prepared
						? "Choose the language for cards, books, narration and Pico."
						: "Choose a listening language for all books."}{" "}
					Translation and audio use your server’s budget.
				</p>
				<div role="group" aria-label="Narration language">
					{narrationLocales.map((code) => (
						<button
							type="button"
							key={code}
							aria-label={narrationLanguages[code] + " narration"}
							aria-pressed={
								(prepared
									? discoverLanguage(draft)
									: (draft.narrationLocale ?? "en")) === code
							}
							onClick={() =>
								edit({
									...draft,
									...(prepared
										? languagePreference(code)
										: { narrationLocale: code }),
								})
							}
						>
							{narrationLanguages[code]}
						</button>
					))}
				</div>
			</section>
			<section className="setup-paper">
				<h2>Choose your reading theme</h2>
				<p>How book pages look on this device.</p>
				<div className="setup-palettes">
					{papers.map((name) => (
						<button
							key={name}
							type="button"
							aria-pressed={name === paper}
							onClick={() => setThemes({ ...themes, [layout]: name })}
						>
							<span
								aria-hidden="true"
								style={{
									background: palettes[name][0],
									color: palettes[name][1],
								}}
							>
								Aa{paper === name && <Check />}
							</span>
							{name}
						</button>
					))}
				</div>
				{storageError && (
					<p role="alert">
						Your browser couldn’t save the theme. Continue to keep your other
						choices.
					</p>
				)}
			</section>
			{examples.length > 0 && (
				<section className="setup-samples">
					<h2>Try a sample</h2>
					<small>
						Optional. These choices tune topics without liking a book.
					</small>
					{sample < 0 && (
						<div className="actions">
							<button className="pill" type="button" onClick={() => next(0)}>
								Show samples
							</button>
						</div>
					)}
					{current && (
						<div className="sample">
							<span className="label">
								Sample {sample + 1} of {examples.length}
							</span>
							<p>
								{"prepared" in current
									? draft.hindi
										? current.hookHi
										: [current.setup, current.hook].filter(Boolean).join(" ")
									: current.passage.en[0]}
							</p>
							<div className="actions">
								<button
									type="button"
									className="pill"
									onClick={() => rate(true)}
								>
									More like this
								</button>
								<button
									type="button"
									className="pill"
									onClick={() => rate(false)}
								>
									Pass
								</button>
							</div>
						</div>
					)}
					{sample === examples.length && <p role="status">Samples complete</p>}
				</section>
			)}
			{guestLibrary && (
				<section className="setup-library">
					<label>
						<input
							type="checkbox"
							checked={merge}
							onChange={(event) => setMerge(event.target.checked)}
						/>
						Bring my guest library
					</label>
					<p>
						Move your reading history, saved ideas and likes to this account.
						This clears the guest copy on this browser.
					</p>
				</section>
			)}
			{error && <p role="alert">{error}</p>}
			<footer>
				{first ? (
					<button
						type="button"
						disabled={busy || uploading}
						onClick={() =>
							apply(
								{ ...taste, introduced: true },
								{ merge: false, skip: true },
							)
						}
					>
						Skip
					</button>
				) : (
					<a href="#/profile" onClick={openLink}>
						Cancel
					</a>
				)}
				<button
					type="button"
					className="setup-submit"
					disabled={busy || uploading}
					onClick={finish}
				>
					{busy
						? "Saving…"
						: welcome
							? "Continue"
							: first
								? "Show my feed"
								: "Save interests"}
					<ArrowRight aria-hidden="true" />
				</button>
			</footer>
		</div>
	);
}
