import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:4173";
export default defineConfig({
	testDir: "e2e",
	use: { baseURL, video: process.env.RIFFLE_RECORD ? "on" : "off" },
	projects: [
		{ name: "desktop", use: { viewport: { width: 1366, height: 900 } } },
		{
			name: "phone",
			use: {
				viewport: { width: 390, height: 844 },
				hasTouch: true,
				reducedMotion: "reduce",
			},
		},
	],
	webServer: {
		command: "bun run dev --host 127.0.0.1 --port 4173 --strictPort",
		url: baseURL,
	},
});
