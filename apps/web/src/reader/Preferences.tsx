import { VoiceMenu, type NarratorSettings } from "./VoiceMenu";
import { readerVoices } from "@riffle/core/languages";
import { useMedia } from "../useMedia";
import {
	useLayoutEffect,
	useEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import {
	BookOpen,
	ChevronRight,
	Check,
	Pencil,
	Plus,
	RotateCcw,
	Trash2,
	X,
} from "lucide-react";
import {
	bookStyle,
	defaults,
	family,
	fonts,
	palettes,
	loadStyles as load,
	storeStyles,
	surfaces,
	textures,
	themes,
	type Preferences,
	type Styles,
} from "./readingStyles";
import "./preferences.css";

function useWakeLock(enabled: boolean) {
	const [error, setError] = useState(false);
	useEffect(() => {
		setError(false);
		if (!enabled || !navigator.wakeLock) return;
		let disposed = false,
			lock: WakeLockSentinel | undefined;
		async function request() {
			if (document.hidden || (lock && !lock.released)) return;
			try {
				lock = await navigator.wakeLock.request("screen");
				if (disposed) await lock.release();
				else setError(false);
			} catch {
				if (!disposed) setError(true);
			}
		}
		void request();
		document.addEventListener("visibilitychange", request);
		return () => {
			disposed = true;
			document.removeEventListener("visibilitychange", request);
			void lock?.release();
		};
	}, [enabled]);
	return error;
}

export function ProfileReadingSettings() {
	return usePreferences(undefined, true).panel;
}
export function usePreferences(
	language?: ReactNode,
	profile = false,
	narrator?: NarratorSettings,
) {
	const wide = useMedia("(min-width: 900px)");
	const dark = useMedia("(prefers-color-scheme: dark)");
	const [wideStyles, setWide] = useState(() => load(true));
	const [compactStyles, setCompact] = useState(() => load(false));
	const styles = wide ? wideStyles : compactStyles;
	const { prefs } = styles;
	const error = useWakeLock(!profile && prefs.awake);
	const [temporary, setTemporary] = useState(false);
	function update(next: Styles) {
		(wide ? setWide : setCompact)(next);
		try {
			storeStyles(wide, next);
			setTemporary(false);
		} catch {
			setTemporary(true);
		}
	}
	return {
		prefs,
		style: bookStyle(prefs, dark),
		panel: (
			<Panel
				language={language}
				narrator={narrator}
				profile={profile}
				styles={styles}
				update={update}
				wide={wide}
				error={error}
				temporary={temporary}
			/>
		),
	};
}

type Fields<T> = {
	[K in keyof Preferences]: Preferences[K] extends T ? K : never;
}[keyof Preferences];

const tabs = ["Themes", "Font", "Layout", "More"] as const;
type Tab = (typeof tabs)[number];
const presets: Record<string, Partial<Preferences>> = {
	Morning: { theme: "Paper", font: "Literata" },
	Night: { theme: "Midnight", texture: "Smooth", size: 22 },
	Classic: {
		theme: "Sepia",
		font: "EB Garamond",
		size: 23,
		texture: "Vintage",
		indent: 1.5,
		paragraph: 0,
		align: "justify",
	},
	Commute: { mode: "scroll", margin: 3, size: 23 },
	Focus: {
		theme: "Light",
		texture: "Smooth",
		font: "Atkinson Hyperlegible Next",
		line: 1.9,
		titles: false,
		progress: false,
		time: false,
		pageNumbers: false,
	},
};

function minWeight(font: Preferences["font"]) {
	return ["Lora", "EB Garamond", "Baskerville"].includes(font) ? 400 : 300;
}
function Panel({
	narrator,
	profile,
	language,
	styles,
	update,
	wide,
	error,
	temporary,
}: {
	profile: boolean;
	language: ReactNode;
	narrator: NarratorSettings | undefined;
	styles: Styles;
	update: (next: Styles) => void;
	wide: boolean;
	error: boolean;
	temporary: boolean;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const body = useRef<HTMLDivElement>(null);
	const narratorTrigger = useRef<HTMLButtonElement>(null);
	const [choosing, setChoosing] = useState(false);
	const showVoices = choosing && !!narrator;
	useLayoutEffect(() => {
		if (!showVoices && dialog.current?.open)
			narratorTrigger.current?.focus({ preventScroll: true });
	}, [showVoices]);
	const [tab, setTab] = useState<Tab>("Themes");
	const [editing, edit] = useState<number | null>(null);
	const [name, setName] = useState("");
	// Saved style indices belong to one layout. Keep the dialog mounted on rotation.
	useLayoutEffect(() => {
		edit(null);
	}, [wide]);
	const { prefs: p, saved } = styles;
	function apply(patch: Partial<Preferences>) {
		update({ ...styles, prefs: { ...p, ...patch } });
	}
	function range(
		label: string,
		field: Fields<number>,
		min: number,
		max: number,
		step = 1,
		unit = "",
	) {
		const value = p[field];
		return (
			<label className="aa-range">
				<span>{label}</span>
				<span>
					{value}
					{unit}
				</span>
				<input
					aria-label={label}
					type="range"
					min={min}
					max={max}
					step={step}
					value={value}
					onChange={(e) => apply({ [field]: e.currentTarget.valueAsNumber })}
				/>
			</label>
		);
	}
	function toggle(label: string, field: Fields<boolean>) {
		return (
			<label className="aa-toggle">
				{label}
				<input
					type="checkbox"
					role="switch"
					checked={Boolean(p[field])}
					onChange={(e) => apply({ [field]: e.currentTarget.checked })}
				/>
			</label>
		);
	}
	function choices(
		field: Fields<string>,
		label: string,
		options: Record<string, string>,
	) {
		return (
			<fieldset>
				<legend>{label}</legend>
				<div className="aa-options">
					{Object.entries(options).map(([value, text]) => (
						<button
							type="button"
							key={value}
							aria-pressed={p[field] === value}
							onClick={() => apply({ [field]: value })}
						>
							{text}
						</button>
					))}
				</div>
			</fieldset>
		);
	}
	function swatches<T extends string>(
		label: string,
		list: readonly T[],
		current: T,
		onPick: (v: T) => void,
		preview: (v: T) => ReactNode,
	) {
		return (
			<fieldset>
				<legend>{label}</legend>
				<div className="aa-swatches">
					{list.map((v) => (
						<button
							type="button"
							key={v}
							aria-label={v}
							aria-pressed={v === current}
							onClick={() => onPick(v)}
						>
							{preview(v)}
							{v}
							{v === current && <Check aria-hidden="true" />}
						</button>
					))}
				</div>
			</fieldset>
		);
	}
	return (
		<>
			<button
				className={profile ? "setting" : "aa-trigger"}
				type="button"
				aria-label="Reading preferences"
				aria-haspopup="dialog"
				onClick={() => dialog.current?.showModal()}
			>
				{profile ? (
					<>
						<BookOpen aria-hidden="true" /> Reading preferences{" "}
						<ChevronRight aria-hidden="true" />
					</>
				) : (
					"Aa"
				)}
			</button>
			<dialog
				ref={dialog}
				className="aa-panel"
				aria-label={showVoices ? "Choose a narrator" : "Reading preferences"}
				data-voices={showVoices}
				onCancel={(e) => {
					if (showVoices) {
						e.preventDefault();
						setChoosing(false);
					}
				}}
				onKeyDown={(e) => e.stopPropagation()}
				onClose={() => {
					edit(null);
					setChoosing(false);
				}}
				onClick={(e) => {
					if (e.target !== e.currentTarget) return;
					const r = e.currentTarget.getBoundingClientRect();
					if (
						e.clientX < r.left ||
						e.clientX > r.right ||
						e.clientY < r.top ||
						e.clientY > r.bottom
					)
						e.currentTarget.close();
				}}
			>
				{showVoices && (
					<VoiceMenu
						key={narrator.locale}
						{...narrator}
						back={() => setChoosing(false)}
					/>
				)}
				<div className="aa-heading">
					<strong>Reading preferences</strong>
					<button
						type="button"
						aria-label="Close preferences"
						onClick={() => dialog.current?.close()}
					>
						<X />
					</button>
				</div>
				<div className="aa-tabs">
					{tabs.map((t) => (
						<button
							type="button"
							key={t}
							aria-pressed={t === tab}
							onClick={() => {
								setTab(t);
								edit(null);
								body.current?.scrollTo(0, 0);
							}}
						>
							{t}
						</button>
					))}
				</div>
				<div ref={body} className="aa-body">
					{language}
					{narrator && (
						<button
							type="button"
							ref={narratorTrigger}
							className="voice-trigger"
							aria-label={"Narrator, " + readerVoices[narrator.value].name}
							onClick={() => setChoosing(true)}
						>
							Narrator
							<span>
								{readerVoices[narrator.value].name}
								<ChevronRight size={16} aria-hidden />
							</span>
						</button>
					)}
					{tab === "Themes" && (
						<>
							{swatches(
								"Page color",
								themes,
								p.theme,
								(theme) =>
									apply(
										theme === "Black"
											? { theme, texture: "Smooth" }
											: { theme },
									),
								(v) => {
									const [background, color] =
										v === "Custom"
											? [p.paper, p.ink]
											: v === "System"
												? [
														"linear-gradient(110deg,#fff 50%,#202628 50%)",
														"#ad7646",
													]
												: palettes[v];
									return <span style={{ background, color }}>Aa</span>;
								},
							)}
							{p.theme === "Custom" && (
								<div className="aa-colors">
									<label>
										Page
										<input
											type="color"
											value={p.paper}
											onChange={(e) => apply({ paper: e.currentTarget.value })}
										/>
									</label>
									<label>
										Ink
										<input
											type="color"
											value={p.ink}
											onChange={(e) => apply({ ink: e.currentTarget.value })}
										/>
									</label>
								</div>
							)}
							{swatches(
								"Paper texture",
								textures,
								p.texture,
								(texture) => apply({ texture }),
								(v) => (
									<span style={{ backgroundImage: surfaces[v] }} />
								),
							)}
							{p.texture !== "Smooth" &&
								range("Texture intensity", "intensity", 0, 100, 1, "%")}
							{range("Page brightness", "brightness", 50, 100, 1, "%")}
						</>
					)}
					{tab === "Font" && (
						<>
							<fieldset>
								<legend>Font family</legend>
								<div className="aa-families">
									{fonts.map((font) => (
										<button
											key={font}
											type="button"
											aria-pressed={p.font === font}
											style={{ fontFamily: family(font) }}
											onClick={() =>
												apply({
													font,
													weight: Math.max(minWeight(font), p.weight),
												})
											}
										>
											{font}
											{p.font === font && <Check aria-hidden="true" />}
										</button>
									))}
								</div>
							</fieldset>
							{range("Font size", "size", 14, 36, 1, " px")}
							{range("Font weight", "weight", minWeight(p.font), 700, 50)}
							{range("Letter spacing", "letter", -2, 10, 1, "%")}
							{range("Word spacing", "word", 0, 35, 1, "%")}
						</>
					)}
					{tab === "Layout" && (
						<>
							{choices("mode", "Reading mode", {
								page: "Pages",
								scroll: "Scroll",
							})}
							{range("Line spacing", "line", 1.2, 2.4, 0.05)}
							{range("Paragraph spacing", "paragraph", 0, 2, 0.05, " em")}
							{range("Max page width", "measure", 32, 144, 1, " ch")}
							{range("Side margins", "margin", 1, 18, 1, "%")}
							{range("Vertical padding", "vertical", 0, 10, 1, "%")}
							{range("First-line indent", "indent", 0, 3, 0.25, " em")}
							{choices("align", "Alignment", {
								left: "Left",
								justify: "Justified",
							})}
							{toggle("Automatic hyphenation", "hyphenate")}
							{p.mode === "page" && (
								<>
									{toggle("Start chapters on a new page", "chapterBreak")}

									{choices("animation", "Page turn", {
										slide: "Slide",
										fade: "Fade",
										none: "None",
									})}
								</>
							)}
						</>
					)}
					{tab === "More" && (
						<>
							<fieldset>
								<legend>Reading styles</legend>
								<div className="aa-presets">
									{Object.entries(presets).map(([title, preset]) => (
										<button
											key={title}
											type="button"
											onClick={() => apply({ ...defaults(wide), ...preset })}
										>
											{title}
										</button>
									))}
								</div>
								{saved.map((s, i) => (
									<div className="aa-saved" key={s.name}>
										<button type="button" onClick={() => apply(s.prefs)}>
											{s.name}
										</button>
										<button
											type="button"
											aria-label={"Rename " + s.name}
											onClick={() => {
												setName(s.name);
												edit(i);
											}}
										>
											<Pencil />
										</button>
										<button
											type="button"
											aria-label={"Delete " + s.name}
											onClick={() => {
												edit(null);
												update({
													...styles,
													saved: saved.filter((_, n) => i !== n),
												});
											}}
										>
											<Trash2 />
										</button>
									</div>
								))}
							</fieldset>
							<fieldset>
								<legend>On the page</legend>
								{toggle("Reading progress", "progress")}
								{toggle("Show titles", "titles")}
								{toggle("Book location", "pageNumbers")}
								{toggle("Time remaining", "time")}
								{toggle("Highlight narration", "highlight")}
								{toggle("Follow narration", "follow")}
								{"wakeLock" in navigator &&
									toggle("Keep screen awake", "awake")}
								{error && (
									<small role="status">Screen wake lock is unavailable.</small>
								)}
							</fieldset>
						</>
					)}
				</div>
				{temporary && (
					<small role="status">
						Changes apply until this reader closes. Storage is unavailable.
					</small>
				)}
				{editing === null ? (
					<div className="aa-footer">
						<button type="button" onClick={() => apply(defaults(wide))}>
							<RotateCcw />
							Reset
						</button>
						<button
							type="button"
							onClick={() => {
								setName("");
								edit(-1);
							}}
						>
							<Plus />
							Save style
						</button>
					</div>
				) : (
					<form
						className="aa-footer"
						onSubmit={(e) => {
							e.preventDefault();
							const next = saved.slice();
							const index = editing === -1 ? next.length : editing;
							next[index] = {
								name: name.trim(),
								prefs: next[index]?.prefs ?? p,
							};
							update({ ...styles, saved: next });
							edit(null);
							setTab("More");
							body.current?.scrollTo(0, 0);
						}}
					>
						<input
							ref={(node) => {
								node?.focus();
							}}
							aria-label="Style name"
							value={name}
							maxLength={40}
							placeholder="Style name"
							onChange={(e) => setName(e.currentTarget.value)}
						/>
						<button
							type="button"
							aria-label="Cancel"
							onClick={() => edit(null)}
						>
							<X />
						</button>
						<button
							type="submit"
							disabled={
								!name.trim() ||
								saved.some((s, n) => s.name === name.trim() && n !== editing)
							}
						>
							Save
						</button>
					</form>
				)}
			</dialog>
		</>
	);
}
