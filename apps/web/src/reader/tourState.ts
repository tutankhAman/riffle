// Only accounts finishing setup on this device should see a first-read tour.
const key = (owner: string) => "riffle:reader-tour:" + owner;
const pending = new Set<string>();
export function queueReaderTour(owner: string) {
	pending.add(owner);
	try {
		localStorage.setItem(key(owner), "pending");
	} catch {
		/* Memory still covers this visit. */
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
