import { expect, test } from "bun:test";
import { discoverMetrics } from "./discoverMetrics";

test("performance samples accept only bounded numeric fields from this site", async () => {
	const origin = "http://localhost:4173";
	const app = discoverMetrics(origin);
	const post = (data: object, site = origin) =>
		app.handle(
			new Request(origin + "/v1/metrics/discover", {
				method: "POST",
				headers: { "content-type": "application/json", origin: site },
				body: JSON.stringify(data),
			}),
		);
	expect((await post({ usable: 415, CLS: 0 })).status).toBe(204);
	expect((await post({ usable: 415 }, "https://example.com")).status).toBe(403);
	for (const sample of [
		{ usable: -1 },
		{ api: 1e9 },
		{ usable: 301, reader: "name" },
		{ errors: "stack" },
	])
		expect((await post(sample)).ok).toBe(false);
});
