import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const proxy = {
	"/api": "http://127.0.0.1:3000",
	"/v1": "http://127.0.0.1:3000",
};
const integrated = process.env.VITE_RIFFLE_CATALOG === "true";
if (integrated && process.env.VITE_RIFFLE_LIVE !== "true")
	throw Error("Catalog builds require the live API");
export default defineConfig({
	publicDir: integrated ? false : "public",
	server: { proxy },
	preview: { proxy },
	plugins: [
		react(),
		tailwindcss(),
		integrated && {
			name: "catalog-build",
			generateBundle() {
				this.emitFile({
					type: "asset",
					fileName: "catalog-build",
					source: "v1",
				});
			},
		},
	],
});
