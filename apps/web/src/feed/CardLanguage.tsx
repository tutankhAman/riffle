import { useEffect, useRef, useState } from "react";
import {
	isNarrationLocale,
	narrationLanguages,
	narrationLocales,
	discoverLanguage,
	languagePreference,
	type NarrationLocale,
} from "@riffle/core/languages";
import { Check, ChevronDown } from "lucide-react";
import { update, useSession } from "../library/session";

function chooseLanguage(code: NarrationLocale) {
	update((data) => ({
		...data,
		taste: { ...data.taste, ...languagePreference(code) },
	}));
}

function label(code: NarrationLocale) {
	return code === "hi" ? "हिन्दी" : narrationLanguages[code];
}

export function CardLanguageMenu({ locale }: { locale: NarrationLocale }) {
	const [open, setOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	function close() {
		setOpen(false);
		trigger.current?.focus();
	}
	return (
		<div
			className="card-languages"
			// WebKit otherwise moves focus to the surrounding main and dismisses settings.
			onMouseDown={(event) => {
				if (event.target instanceof Element && event.target.closest("button"))
					event.preventDefault();
			}}
			onKeyDown={(event) => {
				if (open && event.key === "Escape") {
					event.stopPropagation();
					close();
				}
			}}
		>
			<div className="language-row">
				Language
				<button
					ref={trigger}
					type="button"
					aria-label="Card language"
					aria-expanded={open}
					onClick={() => {
						trigger.current?.focus({ preventScroll: true });
						setOpen(!open);
					}}
				>
					{label(locale)}
					<ChevronDown size={16} aria-hidden="true" />
				</button>
			</div>
			{open && (
				<div
					className="language-choices"
					role="group"
					aria-label="Choose language"
				>
					{narrationLocales.map((code) => (
						<button
							type="button"
							key={code}
							aria-pressed={locale === code}
							onClick={() => {
								chooseLanguage(code);
								close();
							}}
						>
							{label(code)}
							{locale === code && <Check size={15} aria-hidden="true" />}
						</button>
					))}
				</div>
			)}
		</div>
	);
}

export function CardLanguage({ locale }: { locale: NarrationLocale }) {
	return (
		<select
			aria-label="Card language"
			value={locale}
			onChange={(e) => {
				const code = e.target.value;
				if (isNarrationLocale(code)) chooseLanguage(code);
			}}
		>
			{narrationLocales.map((code) => (
				<option key={code} value={code}>
					{label(code)}
				</option>
			))}
		</select>
	);
}

type Copy = {
	setup?: string;
	hook: string;
	reveal?: string;
	prompt?: string;
	answer?: string;
};
export function useCardLanguage(
	active: boolean,
	id: string,
	personal?: { owner: string; number: number },
) {
	const locale = discoverLanguage(useSession().data.taste);
	const owner = personal?.owner;
	const url = owner
		? "/v1/me/imports/" + id + "/audio?part=card&number=" + personal?.number
		: "/v1/audio/" + encodeURIComponent(id) + "/" + locale + "?part=card";
	const key = [owner, url, locale].join(":");
	const needed = locale !== "hi" && locale !== "en";
	const [result, set] = useState<{ key: string; copy: Copy | null }>();
	const [attempt, retry] = useState(0);
	useEffect(() => {
		if (!active || !needed) return;
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const res = await fetch(url, {
					method: "POST",
					redirect: "error",
					signal: controller.signal,
					headers: owner
						? { "x-reader": owner, "x-narration-language": locale }
						: {},
				});
				if (!res.ok) throw Error();
				const copy = await res.json();
				if (!copy?.hook) throw Error();
				if (!controller.signal.aborted) set({ key, copy });
			} catch {
				if (!controller.signal.aborted) set({ key, copy: null });
			}
		}, 300);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [active, needed, key, url, owner, locale, attempt]);
	const copy = needed && result?.key === key ? result.copy : undefined;
	const waiting = needed && !copy;
	const notice = active && waiting && (
		<div className="translation-note" role="status">
			{copy === null ? (
				<button
					type="button"
					onClick={() => {
						set(undefined);
						retry((n) => n + 1);
					}}
				>
					{narrationLanguages[locale]} unavailable · Retry
				</button>
			) : (
				"Translating to " + narrationLanguages[locale] + "…"
			)}
		</div>
	);
	return { locale, copy, waiting, notice };
}
