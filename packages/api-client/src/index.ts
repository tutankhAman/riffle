import { treaty } from "@elysiajs/eden";
import { QueryClient } from "@tanstack/react-query";
import type { App } from "@riffle/api/types";
export function createClient(origin: string) {
	return treaty<App>(origin, { fetch: { credentials: "include" } }).v1;
}
export function createQueries() {
	return new QueryClient({
		defaultOptions: {
			queries: { retry: false, staleTime: 0, networkMode: "always" },
		},
	});
}
