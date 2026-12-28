import { useState } from "react";
import type { Action, JournalProps } from "./types";

export function useSave(dispatch: JournalProps["dispatch"]) {
	const [status, setStatus] = useState<"idle" | "saving" | "failed">("idle");
	async function save(action: Action) {
		if (status === "saving") return false;
		setStatus("saving");
		const success = (await dispatch(action)) !== false;
		setStatus(success ? "idle" : "failed");
		return success;
	}
	return { save, saving: status === "saving", failed: status === "failed" };
}
