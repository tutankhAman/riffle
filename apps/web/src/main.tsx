import { inject } from "@vercel/analytics";
import { conserve } from "./feed/buffer";
import { startMetrics } from "./feed/metrics";
import { AppBoundary, StartupError } from "./errors/Recovery";
import { upgradeBookmark } from "./navigation";
import { AppLoader } from "./AppLoader";
import { account, live, prepared } from "./account/port";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/noto-serif-devanagari";
import "./style.css";
import "./folio.css";
import "./feed/portrait.css";
import "./reader/push.css";
import { createRoot } from "react-dom/client";
import { initialize } from "./library/session";
import { App } from "./App";
// Route transitions restore either a paragraph anchor or the saved page offset.
upgradeBookmark();
if (
	import.meta.env.PROD &&
	import.meta.env.VITE_RIFFLE_CLOUD === "true" &&
	!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
) {
	inject({
		beforeSend(event) {
			// Keep reading paths and intents, excluding auth callbacks and tokens.
			const url = new URL(event.url);
			// Friend links include private invitation codes and reader IDs.
			if (
				url.pathname.startsWith("/api/auth/") ||
				url.pathname.startsWith("/friends/")
			)
				return null;
			url.hash = "";
			for (const key of [...url.searchParams.keys()]) {
				if (
					!["note", "listen", "resume", "preview"].includes(key) &&
					!key.startsWith("utm_")
				)
					url.searchParams.delete(key);
			}
			return { ...event, url: url.href };
		},
	});
}
if (prepared) startMetrics();
history.scrollRestoration = "manual";
const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");
const view = createRoot(root);
view.render(<AppLoader />);
async function start() {
	// Identity lookup and public metadata can run together. Pending reader
	// events must only replay after the catalog and local snapshot are ready.
	const catalog = prepared
		? import("./feed/prepared").then(async (module) => {
				await module.loadDirectory();
				return module.PreparedFeed;
			})
		: undefined;
	// The bundled sample reader must still open after the browser goes offline.
	const ready = Promise.all([
		initialize(),
		catalog,
		prepared ? undefined : import("./reader/Reader"),
	]);
	const identity = (async () => {
		if (!live) return;
		const opening = await window.riffleOpening;
		if (opening && (opening === "returning" || "page" in opening)) {
			// Listen for cross-tab changes without blocking the guest's first card.
			if (typeof BroadcastChannel !== "undefined") {
				const events = new BroadcastChannel("riffle-identity");
				events.onmessage = ({ data }) => {
					if (data?.type !== "library" && data?.type !== "photo")
						location.reload();
				};
				window.addEventListener("riffle-account-ready", () => events.close(), {
					once: true,
				});
			}
			if (opening !== "returning" && !conserve()) {
				// Validate future IndexedDB reads without competing for first paint.
				window.setTimeout(() => {
					if (!document.hidden)
						void import("@riffle/core/librarySchema").catch(() => {});
				}, 230);
			}
			return;
		}
		const { restore } = await import("./account/remote");
		delete window.riffleOpening;
		await restore(ready, opening?.user);
	})();
	try {
		await Promise.all([ready, identity]);
	} catch {
		view.render(<StartupError catalog={prepared} />);
		return;
	}
	if (account?.owner) {
		// Warm offline controls without delaying the first card.
		const offline = Promise.allSettled([
			import("./profile/Profile"),
			import("./account/Account"),
			import("./reader/Preferences"),
		]);
		if (!prepared) await offline;
	}
	view.render(
		<AppBoundary>
			<App PreparedFeed={await catalog} />
		</AppBoundary>,
	);
}
void start().catch(() => {
	view.render(<StartupError />);
});
