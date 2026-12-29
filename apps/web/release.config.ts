import { defineConfig } from "@playwright/test";
export default defineConfig({
	testDir: "catalog",
	testMatch: [
		"account.spec.ts",
		"imports.spec.ts",
		"import-shelf.spec.ts",
		"private-cards.spec.ts",
		"release.spec.ts",
		"performance.spec.ts",
		"media.spec.ts",
		"development.spec.ts",
		"listen-live.spec.ts",
	],
	workers: 1,
	timeout: 90000,
	expect: { timeout: 12000 },
	use: {
		baseURL: "http://127.0.0.1:" + (process.env.RIFFLE_LOCAL_PORT ?? "4176"),
	},
	projects: [
		{ name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
		{ name: "phone", use: { viewport: { width: 390, height: 844 } } },
		...(["firefox", "webkit"] as const).map((browserName) => ({
			name: browserName,
			use: { browserName, viewport: { width: 390, height: 844 } },
		})),
	],
});
