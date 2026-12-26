import { z } from "zod";
import type { CSSProperties } from "react";

export const palettes = {
	Light: ["#ffffff", "#222420", "#8e3e22"],
	Paper: ["#faf6eb", "#29271f", "#9c4424"],
	Sepia: ["#f2dfba", "#492f1d", "#813318"],
	Mist: ["#e4ebe9", "#243634", "#236055"],
	Midnight: ["#202628", "#e2ded3", "#f4b68f"],
	Black: ["#000000", "#efebe1", "#ffc9a2"],
} as const;

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const settings = z.object({
	theme: z.enum([
		...(Object.keys(palettes) as (keyof typeof palettes)[]),
		"System",
		"Custom",
	]),
	paper: color,
	ink: color,
	texture: z.enum(["Smooth", "Paperback", "Grain", "Vintage", "Linen"]),
	intensity: z.number().min(0).max(100),
	brightness: z.number().min(50).max(100),
	font: z.enum([
		"Literata",
		"Newsreader",
		"EB Garamond",
		"Baskerville",
		"Lora",
		"Source Serif 4",
		"Merriweather",
		"Inter",
		"Atkinson Hyperlegible Next",
		"Noto Serif Devanagari",
		"System",
	]),
	size: z.number().min(14).max(36),
	weight: z.number().min(300).max(700),
	letter: z.number().min(-2).max(10),
	word: z.number().min(0).max(35),
	line: z.number().min(1.2).max(2.4),
	paragraph: z.number().min(0).max(2),
	indent: z.number().min(0).max(3),
	measure: z.number().min(32).max(144),
	margin: z.number().min(1).max(18),
	vertical: z.number().min(0).max(10),
	align: z.enum(["left", "justify"]),
	hyphenate: z.boolean(),
	mode: z.enum(["page", "scroll"]),
	animation: z.enum(["slide", "fade", "none"]),
	chapterBreak: z.boolean(),
	progress: z.boolean(),
	follow: z.boolean(),
	highlight: z.boolean(),
	titles: z.boolean(),
	pageNumbers: z.boolean(),
	time: z.boolean(),
	awake: z.boolean(),
});

export type Preferences = z.infer<typeof settings>;
export const fonts = settings.shape.font.options;
export const themes = settings.shape.theme.options;
export const textures = settings.shape.texture.options;
export const defaults = (wide: boolean): Preferences => ({
	theme: "Paper",
	paper: palettes.Paper[0],
	ink: palettes.Paper[1],
	texture: "Paperback",
	intensity: 28,
	brightness: 100,
	font: "Literata",
	size: wide ? 22 : 19,
	weight: 400,
	letter: 0,
	word: 0,
	line: 1.7,
	paragraph: 0.74,
	indent: 0,
	measure: 76,
	margin: wide ? 4 : 6,
	vertical: wide ? 4 : 2,
	align: "left",
	hyphenate: true,
	mode: wide ? "page" : "scroll",
	animation: "slide",
	chapterBreak: false,
	progress: true,
	follow: true,
	highlight: true,
	titles: true,
	pageNumbers: true,
	time: true,
	awake: false,
});

const storeSchema = z.object({
	prefs: settings,
	saved: z.array(
		z.object({ name: z.string().trim().min(1).max(40), prefs: settings }),
	),
});

export type Styles = z.infer<typeof storeSchema>;

export function restoreStyles(raw: string | null, wide: boolean): Styles {
	if (raw) {
		try {
			return storeSchema.parse(JSON.parse(raw));
		} catch {
			// An older schema or damaged settings must never block opening a book.
		}
	}
	return { prefs: defaults(wide), saved: [] };
}

export function family(font: Preferences["font"]) {
	if (font === "Baskerville")
		return 'Baskerville, "Libre Baskerville Variable", "Noto Serif Devanagari Variable", Georgia, serif';
	return font === "System"
		? 'system-ui, "Noto Serif Devanagari Variable", sans-serif'
		: '"' +
				font +
				' Variable", "Noto Serif Devanagari Variable", Georgia, serif';
}

export function palette(p: Preferences, dark: boolean) {
	if (p.theme === "System") return dark ? palettes.Midnight : palettes.Light;
	if (p.theme !== "Custom") return palettes[p.theme];
	return [p.paper, p.ink, p.ink] as const;
}

function isDarkPaper(paper: string) {
	const rgb = Number.parseInt(paper.slice(1), 16);
	return (
		0.299 * (rgb >> 16) + 0.587 * ((rgb >> 8) & 255) + 0.114 * (rgb & 255) < 140
	);
}

// Preserve readable controls even if the reader chooses two similar colors.
function customControls(p: Preferences) {
	if (p.theme !== "Custom")
		return {
			"--control-ink": "var(--ink)",
			"--control-paper": "var(--paper)",
			"--control-accent": "var(--accent)",
		};
	const [paper, ink, accent] = isDarkPaper(p.paper)
		? palettes.Midnight
		: palettes.Paper;
	return {
		"--control-ink": ink,
		"--control-paper": paper,
		"--control-accent": accent,
	};
}

function grain(frequency: string, seed: number) {
	const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192">
	<filter id="n" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${frequency}" numOctaves="3" seed="${seed}" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
	<path fill="white" filter="url(#n)" d="M0 0h192v192H0z"/></svg>`;
	return 'url("data:image/svg+xml,' + encodeURIComponent(tile) + '")';
}
const weave = "transparent 0 2px, #0002 2px 3px, #fff4 3px 4px";
export const surfaces = {
	Smooth: "none",
	Paperback: grain("0.39 0.87", 12),
	Grain: grain("0.89", 2),
	Vintage: grain("0.029 0.048", 3) + ", " + grain("0.53", 7),
	Linen: `repeating-linear-gradient(0deg,${weave}), repeating-linear-gradient(90deg,${weave})`,
};

export function bookStyle(p: Preferences, dark: boolean): CSSProperties {
	const [paper, ink, accent] = palette(p, dark);
	return {
		...customControls(p),
		"--glass-strength": isDarkPaper(paper) ? "32%" : "22%",
		"--glass-glint": isDarkPaper(paper) ? "#ffffff10" : "#ffffff26",
		"--glass-rim": isDarkPaper(paper) ? "#ffffff38" : "#ffffff8a",
		"--paper": paper,
		"--ink": ink,
		"--accent": accent,
		"--muted": "color-mix(in srgb, var(--ink) 72%, var(--paper))",
		"--line": "color-mix(in srgb, var(--ink) 16%, var(--paper))",
		"--measure": p.measure + "ch",
		"--margin": p.margin + "vw",
		"--vertical": p.vertical + "dvh",
		"--reader-font": family(p.font),
		"--reader-size": p.size + "px",
		"--reader-weight": p.weight,
		"--reader-line": p.line,
		"--reader-letter": p.letter / 100 + "em",
		"--reader-word": p.word / 100 + "em",
		"--reader-gap": p.paragraph + "em",
		"--reader-indent": p.indent + "em",
		"--reader-align": p.align,
		"--reader-hyphens": p.hyphenate ? "auto" : "manual",
		"--reader-surface": surfaces[p.texture],
		"--reader-intensity": p.intensity / 300,
		"--reader-dim": 1 - p.brightness / 100,
		"--reader-break": p.chapterBreak && p.mode === "page" ? "column" : "auto",
		"--reader-highlight": p.highlight
			? "color-mix(in srgb, var(--accent) 22%, transparent)"
			: "transparent",
	} as CSSProperties;
}

export const styleKey = (wide: boolean) =>
	"riffle:reading-styles:v1:" + (wide ? "wide" : "compact");
export function loadStyles(wide: boolean) {
	let raw = null;
	try {
		raw = localStorage.getItem(styleKey(wide));
	} catch {
		/* Storage may be disabled. */
	}
	return restoreStyles(raw, wide);
}

export function storeStyles(wide: boolean, next: Styles) {
	localStorage.setItem(styleKey(wide), JSON.stringify(next));
}
