import { useState } from "react";
export function useAccountAction() {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function run(task: () => Promise<void>) {
		if (busy) return;
		setBusy(true);
		setError("");
		try {
			await task();
		} catch {
			setError(
				"Couldn’t finish. Check your connection and account details, then retry.",
			);
		} finally {
			setBusy(false);
		}
	}
	return { busy, error, setError, run };
}
