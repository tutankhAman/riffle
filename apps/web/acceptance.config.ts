import { defineConfig } from "@playwright/test";
import base from "./playwright.config";
const sizes = [
	{ width: 320, height: 568 },
	{ width: 390, height: 844 },
	{ width: 768, height: 1024 },
	{ width: 1440, height: 960 },
	{ width: 844, height: 390 },
];
const engines = ["chromium", "webkit", "firefox"] as const;
export default defineConfig({
	...base,
	outputDir: "test-results/matrix",
	use: { ...base.use, baseURL: "http://127.0.0.1:4174" },
	webServer: {
		command: "bunx vite preview --host 127.0.0.1 --port 4174 --strictPort",
		url: "http://127.0.0.1:4174",
	},
	testMatch: "acceptance.spec.ts",
	workers: 3,
	projects: engines.flatMap((browserName) =>
		sizes.map((viewport) => ({
			name: browserName + "-" + viewport.width,
			use: {
				browserName,
				viewport,
				reducedMotion: "reduce" as const,
			},
		})),
	),
});
