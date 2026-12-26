import type { Remote } from "../account/remote";
import type { Taste } from "@riffle/core/library";
import { update } from "../library/session";

function addQuote(dialog: HTMLDialogElement) {
	const quote = document.createElement("blockquote");
	for (const line of [
		"“There is no Frigate like a Book",
		"To take us Lands away.”",
	]) {
		const span = document.createElement("span");
		span.textContent = line;
		quote.append(span);
	}
	const author = document.createElement("a");
	author.href = "https://poets.org/poem/there-no-frigate-book-1263";
	author.target = "_blank";
	author.rel = "noopener";
	author.textContent = "— Emily Dickinson";
	dialog.append(quote, author);
}

// Stay in the top layer across the session change, which unmounts Login.
function showWipe(quote: boolean) {
	const dialog = document.createElement("dialog");
	dialog.className = quote ? "welcome-quote" : "login-wipe";
	dialog.setAttribute("aria-label", "Welcome to Riffle");
	const surface = document.createElement("div");
	surface.className = "quote-surface";
	dialog.append(surface);
	if (quote) addQuote(dialog);
	document.body.append(dialog);
	dialog.showModal();
	return { dialog, surface };
}

// Allow slow catalog responses a little extra time, but always expose retry UI.
function waitForFeed() {
	const ready = () =>
		document.querySelector(
			'[data-page="discover"] main, main.sheet:not([role="status"])',
		);
	if (ready()) return;
	return new Promise<void>((resolve) => {
		const observer = new MutationObserver(() => {
			if (ready()) finish();
		});
		const timer = window.setTimeout(finish, 1800);
		function finish() {
			observer.disconnect();
			clearTimeout(timer);
			resolve();
		}
		observer.observe(document.body, { childList: true, subtree: true });
	});
}

function openDiscover() {
	history.replaceState(null, "", "#/discover");
	window.dispatchEvent(new Event("riffle-navigation"));
}

export function finishLogin(reader: Remote, revalidate = false) {
	return runWipe(async () => {
		await reader.start(revalidate, openDiscover);
		// Returning after an interrupted signup keeps all existing preferences.
		if (!reader.snapshot.data.taste.introduced)
			update((current) => ({
				...current,
				taste: { ...current.taste, introduced: true },
			}));
	}, false);
}

export async function finishWelcome(
	taste: Taste,
	skip: boolean,
	join?: () => Promise<void>,
) {
	async function save() {
		if (join) await join();
		// Set the destination before publishing introduced=true. Otherwise
		// Login can remount and send the new account back to the previous page.
		if (!skip) openDiscover();
		update((current) => ({ ...current, taste }));
	}
	if (skip) return save();
	return runWipe(save, true);
}

async function runWipe(save: () => Promise<void>, quote: boolean) {
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) return save();
	const { dialog, surface } = showWipe(quote);
	const timing = {
		duration: quote ? 880 : 490,
		easing: "cubic-bezier(.45,0,.22,1)",
		fill: "forwards",
	} as const;
	const wipe = (from: number, to: number) =>
		surface.animate(
			[from, to].map((position) => ({
				transform: `translate3d(0,${position}%,0)`,
			})),
			timing,
		);
	// The opaque center travels from below the viewport to above it.
	const entrance = wipe(100, 0);
	let timer: number | undefined;
	dialog.onkeydown = (event) => event.stopPropagation();
	dialog.oncancel = (event) => event.preventDefault();
	const hold = quote
		? new Promise<void>((advance) => {
				timer = window.setTimeout(advance, 3800);
				// Advance early without interrupting the save.
				dialog.oncancel = (event) => {
					event.preventDefault();
					advance();
				};

				dialog.onclick = (event) => {
					if (!(event.target instanceof HTMLAnchorElement)) advance();
				};
			})
		: undefined;
	try {
		await entrance.finished;
		await save();
		await hold;
		await waitForFeed();
		// Give the first illustration a short head start on a cold cache.
		const art = document.querySelector<HTMLImageElement>(
			'[data-page="discover"] [data-active="true"] .art img',
		);
		if (art && !art.complete) {
			await Promise.race([
				art.decode().catch(() => {}),
				new Promise((resolve) => setTimeout(resolve, 500)),
			]);
		}
		dialog.classList.add("leaving");
		await wipe(0, -100).finished;
	} finally {
		clearTimeout(timer);
		dialog.close();
		dialog.remove();
		document
			.querySelector<HTMLElement>('[data-page="discover"] main')
			?.focus({ preventScroll: true });
	}
}
