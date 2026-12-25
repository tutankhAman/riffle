import { live } from "./account/port";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/noto-serif-devanagari";
import "./style.css";
import { createRoot } from "react-dom/client";
import { initialize } from "./library/session";
import { App } from "./App";
// Route transitions restore either a paragraph anchor or the saved page offset.
history.scrollRestoration = "manual";
const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");
const view = createRoot(root);
async function start() {
	await initialize();
	if (live) {
		const { restore } = await import("./account/remote");
		await restore();
	}
	view.render(<App />);
}
void start();
