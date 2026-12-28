import { inject } from "@vercel/analytics";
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
if (import.meta.env.PROD && import.meta.env.VITE_RIFFLE_CLOUD === "true") {
	inject({
		beforeSend(event) {
			// Keep reading paths and intents, excluding auth callbacks and tokens.
			const url = new URL(event.url);
			if (url.pathname.startsWith("/api/auth/")) return null;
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
history.scrollRestoration = "manual";
const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");
const view = createRoot(root);
view.render(<AppLoader />);
async function start() {
	const remote = live ? import("./account/remote") : null;
	const guest = initialize();
	if (prepared) {
		try {
			const { loadDirectory } = await import("./feed/prepared");
			await loadDirectory();
		} catch {
			view.render(
				<main className="sheet">
					<h1>Catalog unavailable</h1>
					<button
						className="primary"
						type="button"
						onClick={() => location.reload()}
					>
						Try again
					</button>
				</main>,
			);
			return;
		}
	}
	await guest;
	if (remote) {
		const { restore } = await remote;
		await restore();
		// Keep sync controls available if a signed-in reader loses connectivity.
		if (account?.owner)
			await Promise.allSettled([
				import("./account/Account"),
				import("./reader/Preferences"),
			]);
	}
	view.render(<App />);
}
void start().catch(() => {
	view.render(
		<main className="sheet">
			<h1>Couldn’t open Riffle</h1>
			<button
				type="button"
				className="primary"
				onClick={() => location.reload()}
			>
				Try again
			</button>
		</main>,
	);
});
