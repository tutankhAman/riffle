import { defineConfig } from "@playwright/test";
import live from "./live.config";
export default defineConfig({
	...live,
	// The local parser accepts one book at a time across all browsers.
	...(process.env.RIFFLE_TEST_IMPORTS === "true" ? { workers: 1 } : {}),
	testDir: "catalog",
	testIgnore:
		process.env.RIFFLE_DEMO === "true"
			? ["release.spec.ts"]
			: ["release.spec.ts", "demo.spec.ts"],
	use: {
		...live.use,
		video: process.env.RIFFLE_DEMO === "true" ? "on" : "off",
	},
	projects: [
		{ name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
		{ name: "phone", use: { viewport: { width: 390, height: 844 } } },
	],
});
