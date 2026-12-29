import { defineConfig } from "@playwright/test";
export default defineConfig({
	testDir: "published",
	use: { baseURL: "https://riffle.aamn.dev" },
	timeout: 90000,
	expect: { timeout: 15000 },
	workers: 1,
});
