import { Elysia, t } from "elysia";

const measure = t.Optional(t.Integer({ minimum: 0, maximum: 86400000 }));
const sample = t.Object(
	{
		usable: measure,
		art: measure,
		change: measure,
		stalls: measure,
		errors: measure,
		api: measure,
		server: measure,
		heap: measure,
		CLS: measure,
		INP: measure,
		LCP: measure,
	},
	{ additionalProperties: false, minProperties: 1 },
);

export function discoverMetrics(origin: string) {
	let minute = 0,
		count = 0;
	return new Elysia({ normalize: false }).post(
		"/v1/metrics/discover",
		({ body, request, status }) => {
			if (request.headers.get("origin") !== origin) return status(403);
			const now = Math.floor(Date.now() / 60000);
			if (now !== minute) {
				minute = now;
				count = 0;
			}
			if (++count <= 120)
				console.info("discover.performance", JSON.stringify(body));
			return status(204);
		},
		{ body: sample },
	);
}
