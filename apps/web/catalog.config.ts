import { defineConfig } from "@playwright/test";
import live from "./live.config";
export default defineConfig({
	...live,
	testDir: "catalog",
	projects: [
		{ name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
		{ name: "phone", use: { viewport: { width: 390, height: 844 } } },
	],
});
