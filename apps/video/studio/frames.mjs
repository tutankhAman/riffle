import "./prepare.mjs";
import { bundle } from "@remotion/bundler";
import {
	renderStill,
	selectComposition,
	openBrowser,
} from "@remotion/renderer";
import { resolve } from "node:path";
const serveUrl = await bundle({ entryPoint: resolve("src/index.ts") });
const browserExecutable = process.env.CHROME;
const puppeteerInstance = await openBrowser("chrome", { browserExecutable });
try {
	const composition = await selectComposition({
		serveUrl,
		id: "Riffle-Style",
		browserExecutable,
		puppeteerInstance,
	});
	for (const [frame, name] of [
		[90, "01-Intro"],
		[332, "02-Discover"],
		[520, "03-Reveal"],
		[960, "04-Passage"],
		[1180, "05-Languages"],
		[1500, "06-Recall"],
		[1620, "07-Library"],
		[1750, "08-Riffle"],
	]) {
		await renderStill({
			serveUrl,
			composition,
			frame,
			browserExecutable,
			puppeteerInstance,
			output: resolve("../frames/" + name + ".png"),
		});
		console.log(name);
	}
} finally {
	await puppeteerInstance.close({ silent: true });
}
