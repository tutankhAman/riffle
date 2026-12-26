import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:4175";
if (
	!process.env.DATABASE_URL ||
	!new URL(process.env.DATABASE_URL).pathname.endsWith("_test")
)
	throw new Error("Use an isolated _test database");
export default defineConfig({
	testDir: "integration",
	use: { baseURL },
	timeout: 90000,
	expect: { timeout: 12000 },
	webServer: [
		{
			command: "cd ../.. && bun run api",
			env: {
				PUBLIC_ORIGIN: baseURL,
				PORT: "3000",
				RIFFLE_PRISM_ENABLED: "false",
				RIFFLE_AUDIO_MODE:
					process.env.RIFFLE_TEST_AUDIO === "true" ? "development" : "release",
			},
			url: "http://127.0.0.1:3000/v1/books/ledger",
		},
		{
			command:
				"bunx vite build --outDir node_modules/.cache/riffle-preview && bunx vite preview --outDir node_modules/.cache/riffle-preview --host 127.0.0.1 --port 4175 --strictPort",
			env: {
				VITE_RIFFLE_LIVE: "true",
				VITE_RIFFLE_TEST_DICTATION: process.env.RIFFLE_TEST_CATALOG ?? "false",
				VITE_RIFFLE_CATALOG:
					process.env.RIFFLE_TEST_CATALOG === "true" ? "true" : "false",
				DATABASE_URL: "",
				DIRECT_DATABASE_URL: "",
				BETTER_AUTH_SECRET: "",
			},
			url: baseURL,
		},
	],
});
