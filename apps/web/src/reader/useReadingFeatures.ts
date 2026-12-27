import { useEffect, useState } from "react";
import { account } from "../account/port";

export function useReadingFeatures(active: boolean) {
	const owner = account?.owner;
	const [flags, set] = useState<{
		owner: string;
		speech: boolean;
		dictate: boolean;
		conversation: boolean;
	}>();
	useEffect(() => {
		if (!active || !owner) return;
		const controller = new AbortController();
		void fetch("/v1/reading/features", {
			cache: "no-store",
			redirect: "error",
			signal: controller.signal,
		})
			.then((r) => r.json())
			.then((value) => {
				if (!controller.signal.aborted)
					set({
						owner,
						speech: value.speech === true,
						dictate: value.dictate === true,
						conversation: value.conversation === true,
					});
			})
			.catch(() => {});
		return () => controller.abort();
	}, [owner, active]);
	return flags?.owner === owner && active ? flags : undefined;
}
