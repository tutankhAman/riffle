// A separate, dependency-free entry runs while the main bundle downloads.
// Never speculate on a signed-in profile or a returning guest's preferences.
export type Visitor = {
	id: string;
	email: string;
	name: string;
	image?: string | null;
};
export type Opening =
	| { user: Visitor }
	| { requestId: string; page: Promise<Response | null> }
	| "returning";
declare global {
	interface Window {
		riffleOpening?: Promise<Opening | undefined>;
	}
}

async function openGuest(): Promise<Opening | undefined> {
	const returning =
		!indexedDB.databases ||
		(await indexedDB.databases()).some((db) => db.name === "riffle-guest");
	const identity = await fetch("/api/auth/get-session", {
		credentials: "include",
		cache: "no-store",
		signal: AbortSignal.timeout(4000),
	});
	if (!identity.ok) return;
	const session = await identity.json();
	if (session !== null) {
		const user = session?.user;
		if (
			typeof user?.id !== "string" ||
			typeof user.name !== "string" ||
			typeof user.email !== "string"
		)
			return;
		return {
			user: {
				id: user.id,
				name: user.name,
				email: user.email,
				image: user.image,
			},
		};
	}
	if (returning) return "returning";
	const requestId = crypto.randomUUID();
	const page = fetch("/v1/feed", {
		method: "POST",
		credentials: "include",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({
			requestId,
			mode: "mixed",
			locale: "en",
			genres: [],
			likes: [],
			preferred: [],
			avoided: [],
			recent: [],
		}),
		signal: AbortSignal.timeout(8000),
	}).catch(() => null);
	return { requestId, page };
}
if (
	(location.pathname === "/" || location.pathname === "/discover") &&
	!location.hash &&
	!location.search
) {
	window.riffleOpening = openGuest().catch(() => undefined);
}
