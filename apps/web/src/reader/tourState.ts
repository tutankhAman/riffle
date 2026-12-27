// Only accounts created on this device should see a first-read tour.
const key = (owner: string) => "riffle:signup-tour:" + owner;
const pending = new Set<string>();
export function queueReaderTour(owner: string) {
	try {
		localStorage.setItem(key(owner), "pending");
	} catch {
		pending.add(owner);
	}
}
export function pendingTour(owner?: string) {
	if (new URLSearchParams(location.search).get("preview") === "reader")
		return "preview";

	if (!owner) return "";
	try {
		if (localStorage.getItem(key(owner)) === "pending") return owner;
	} catch {
		/* Use memory. */
	}
	return pending.has(owner) ? owner : "";
}
export function finishTour(owner: string) {
	if (owner === "preview") return;
	pending.delete(owner);
	try {
		localStorage.removeItem(key(owner));
	} catch {
		/* Storage is optional. */
	}
}
