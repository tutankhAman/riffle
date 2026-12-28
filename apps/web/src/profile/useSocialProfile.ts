import { useEffect, useState } from "react";
import { getFriends, observeJournal } from "../friends/live";

export type SocialProfile = {
	handle: string;
	discoverable?: boolean;
	count: number;
	avatar: number;
	incoming: number;
};

export function useSocialProfile(
	owner: string | undefined,
	section: "profile" | "friends" | "other",
) {
	const [social, setSocial] = useState<SocialProfile & { owner: string }>();
	useEffect(() => {
		if (!owner) return;
		// Friends already refreshes its journal and publishes each accepted change.
		if (section === "friends")
			return observeJournal((id, { me, journal }) => {
				if (owner === id)
					setSocial({
						owner,
						handle: me.handle,
						avatar: me.avatar,
						count: journal.friends.length,
						incoming: journal.incoming.length,
					});
			});
		let pending: AbortController | undefined;
		function refresh() {
			if (!owner || document.hidden || pending) return;
			const controller = new AbortController();
			pending = controller;
			getFriends<{ profile: SocialProfile | null }>(
				"/summary",
				controller.signal,
			)
				.then(({ profile }) => {
					if (!controller.signal.aborted)
						setSocial(profile ? { owner, ...profile } : undefined);
				})
				.catch(() => {
					/* Keep the local profile usable offline. */
				})
				.finally(() => {
					if (pending === controller) pending = undefined;
				});
		}
		function changed() {
			pending?.abort();
			pending = undefined;
			refresh();
		}
		window.addEventListener("riffle-social-change", changed);
		refresh();
		const timer = window.setInterval(
			refresh,
			section === "profile" ? 30000 : 60000,
		);
		window.addEventListener("online", refresh);
		window.addEventListener("focus", refresh);
		document.addEventListener("visibilitychange", refresh);
		return () => {
			pending?.abort();
			window.clearInterval(timer);
			window.removeEventListener("riffle-social-change", changed);
			window.removeEventListener("online", refresh);
			window.removeEventListener("focus", refresh);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, [owner, section]);
	return owner && social?.owner === owner ? social : undefined;
}
