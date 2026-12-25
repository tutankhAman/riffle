import { treaty } from "@elysiajs/eden";
import type { App } from "@riffle/api/types";
export function createClient(origin: string) {
	return treaty<App>(origin, { fetch: { credentials: "include" } }).v1;
}
