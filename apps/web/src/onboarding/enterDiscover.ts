import type { Taste } from "@riffle/core/library";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { AppLoader } from "../AppLoader";
import type { Remote } from "../account/remote";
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
function showDialog(className: string) {
	const dialog = document.createElement("dialog");
	dialog.className = className;
	dialog.setAttribute("aria-label", "Welcome to Riffle");
	dialog.onkeydown = (event) => event.stopPropagation();
	dialog.oncancel = (event) => event.preventDefault();
	document.body.append(dialog);
	dialog.showModal();
	return dialog;
}

function closeDialog(dialog: HTMLDialogElement) {
	dialog.close();
	dialog.remove();
	document
		.querySelector<HTMLElement>(
			'[data-page="discover"] main, [data-page="friends"] main',
		)
		?.focus({ preventScroll: true });
}

// Allow slow catalog responses a little extra time, but always expose retry UI.
function waitForFeed() {
	const ready = () =>
		document.querySelector(
			'[data-page="discover"] main, [data-page="friends"] main:not(.friends-access), main.sheet:not([role="status"])',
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

// Keep an invitation through login and account creation. Never redirect off-site.
function friendsReturn() {
	// The embedded account form is already on the intended Friends route.
	if (
		location.pathname === "/friends" ||
		location.pathname.startsWith("/friends/")
	)
		return location.pathname + location.search;
	if (!/^\/login(?:\/signup)?$/.test(location.pathname)) return;
	const target = new URLSearchParams(location.search).get("returnTo");
	return target &&
		/^\/friends(?:\/(?:join\/[0-9a-f-]{36}|people|invite|leaderboard|achievements))?$/.test(
			target,
		)
		? target
		: undefined;
}
function openDestination() {
	if (location.pathname.startsWith("/friends")) window.scrollTo(0, 0);
	history.replaceState(null, "", friendsReturn() ?? "/discover");
	window.dispatchEvent(new Event("riffle-navigation"));
}

export async function finishLogin(reader: Remote, revalidate = false) {
	const dialog = showDialog("login-loader");
	const root = createRoot(dialog);
	try {
		root.render(createElement(AppLoader));
		await reader.start(revalidate, openDestination);
		// Returning after an interrupted signup keeps all existing preferences.
		if (!reader.snapshot.data.taste.introduced)
			update((current) => ({
				...current,
				taste: { ...current.taste, introduced: true },
			}));
		await waitForDiscover();
	} finally {
		root.unmount();
		closeDialog(dialog);
	}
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
		if (!skip || friendsReturn()) openDestination();
		update((current) => ({ ...current, taste }));
	}
	if (skip) return save();
	return runWelcome(save);
}

async function runWelcome(save: () => Promise<void>) {
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) return save();
	const dialog = showDialog("welcome-quote");
	const surface = document.createElement("div");
	surface.className = "quote-surface";
	dialog.append(surface);
	addQuote(dialog);
	const timing = {
		duration: 880,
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
	const hold = new Promise<void>((advance) => {
		timer = window.setTimeout(advance, 3800);
		// Advance early without interrupting the save.
		dialog.oncancel = (event) => {
			event.preventDefault();
			advance();
		};

		dialog.onclick = (event) => {
			if (!(event.target instanceof HTMLAnchorElement)) advance();
		};
	});
	try {
		await entrance.finished;
		await save();
		await hold;
		await waitForDiscover();
		dialog.classList.add("leaving");
		await wipe(0, -100).finished;
	} finally {
		clearTimeout(timer);
		closeDialog(dialog);
	}
}

async function waitForDiscover() {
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
}
