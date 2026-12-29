import { webArt } from "./web-art";
import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type ProxyOptions } from "vite";

const apiPort = process.env.RIFFLE_LOCAL_PORT ?? "3000";
if (!/^\d{1,5}$/.test(apiPort)) throw Error("Invalid local API port");
const target = "http://127.0.0.1:" + apiPort;
const api: ProxyOptions = {
	target,
	configure(proxy) {
		proxy.on("proxyReq", (outgoing, request) => {
			// The integrated API expects its own origin for same-origin writes.
			if (
				process.env.RIFFLE_LOCAL_PORT &&
				request.headers.host?.startsWith("127.0.0.1:") &&
				request.headers.origin === "http://" + request.headers.host
			) {
				outgoing.setHeader("origin", target);
			}
		});
	},
};
const proxy = { "/api": api, "/v1": api };
const integrated = process.env.VITE_RIFFLE_CATALOG === "true";
if (integrated && process.env.VITE_RIFFLE_LIVE !== "true")
	throw Error("Catalog builds require the live API");
export default defineConfig({
	build: {
		assetsInlineLimit(path) {
			if (path.includes("/feed/thumbs/")) return false;
		},
		rollupOptions: { input: ["index.html", "404.html"] },
	},
	publicDir: integrated ? false : "public",
	server: { proxy },
	preview: { proxy },
	plugins: [
		react(),
		{
			name: "pdf-image-decoders",
			generateBundle() {
				for (const name of [
					"openjpeg_nowasm_fallback.js",
					"jbig2_nowasm_fallback.js",
				]) {
					this.emitFile({
						type: "asset",
						fileName: "assets/" + name,
						source: readFileSync("node_modules/pdfjs-dist/wasm/" + name),
					});
				}
			},
		},
		tailwindcss(),
		{
			name: "absolute-share-image",
			transformIndexHtml: {
				order: "post",
				handler(html) {
					// Share crawlers need the full URL after Vite fingerprints the banner.
					return html.replace(
						/(<meta (?:property="og:image"|name="twitter:image") content=")/g,
						"$1https://riffle.aamn.dev",
					);
				},
			},
		},
		integrated && {
			name: "catalog-build",

			buildStart() {
				if (this.meta.watchMode) return;
				this.emitFile({
					type: "chunk",
					id: "./src/opening.ts",
					name: "opening",
				});
			},
			transformIndexHtml(_, context) {
				if (context.path !== "/index.html") return;
				const chunks = Object.values(context.bundle ?? {});
				const opening = chunks.find(
					(chunk) => chunk.type === "chunk" && chunk.name === "opening",
				);
				const prepared = chunks.find(
					(chunk) => chunk.type === "chunk" && chunk.name === "prepared",
				);
				const warm =
					prepared?.type === "chunk"
						? [
								prepared.fileName,
								...prepared.imports.filter(
									(name) => !name.startsWith("assets/index-"),
								),
							]
						: [];
				return [
					{
						tag: "script",
						attrs: {
							type: "module",
							src: opening ? "/" + opening.fileName : "/src/opening.ts",
						},
						injectTo: "head-prepend",
					},
					...warm.map((name) => ({
						tag: "link",
						attrs: { rel: "modulepreload", href: "/" + name, crossorigin: "" },
					})),
					{
						tag: "link",
						attrs: {
							rel: "preload",
							as: "fetch",
							href: "/v1/directory",
							crossorigin: "use-credentials",
						},
						injectTo: "head-prepend",
					},
				];
			},
			async generateBundle() {
				for (const asset of await webArt())
					this.emitFile({ type: "asset", ...asset });
				this.emitFile({
					type: "asset",
					fileName: "catalog-build",
					source: "v1",
				});
			},
		},
	],
});
