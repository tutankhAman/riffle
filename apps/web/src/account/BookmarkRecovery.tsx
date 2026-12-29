import { useState } from "react";
import { allStories } from "@riffle/core/catalog";
import { update, useSession } from "../library/session";
import { openLink } from "../navigation";
import { guestBookmarks } from "./guest";
import { account } from "./port";
import type { Remote } from "./remote";

function preview(ids: string[], saved: string[]) {
	const catalog = new Set(allStories.map((story) => story.id));
	const existing = new Set(saved);
	const additions: string[] = [];
	let duplicates = 0;
	let unavailable = 0;
	for (const id of new Set(ids)) {
		if (id.startsWith("private-") || !catalog.has(id)) unavailable++;
		else if (existing.has(id)) duplicates++;
		else additions.push(id);
	}
	return { additions, duplicates, unavailable };
}

export function BookmarkRecovery({ reader }: { reader: Remote }) {
	const { data } = useSession();
	const [open, setOpen] = useState(false);
	const [ids, setIds] = useState<string[]>();
	const [copied, setCopied] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const plan = ids && preview(ids, data.saved);

	function reset() {
		setOpen(false);
		setIds(undefined);
		setError("");
		setCopied(false);
	}

	async function check(copy: boolean) {
		setBusy(true);
		setError("");
		try {
			const current = await guestBookmarks();
			if (account !== reader) return;
			setIds(current);
			if (!copy || !plan) return;
			const next = preview(current, reader.snapshot.data.saved);
			if (
				reader.conflict ||
				next.additions.length !== plan.additions.length ||
				next.additions.some((id, i) => id !== plan.additions[i])
			) {
				setError("Bookmarks changed. Check the updated counts before copying.");
				return;
			}
			update((before) => ({
				...before,
				saved: [...new Set([...before.saved, ...next.additions])],
			}));
			const stored = await reader.localWrites();
			if (account !== reader) return;
			if (!stored) {
				setError(
					"Device storage unavailable. Keep this tab open until sync completes. Guest bookmarks are unchanged.",
				);
				return;
			}
			setCopied(true);
		} catch {
			setError("Couldn’t check bookmarks on this browser. Please try again.");
		} finally {
			setBusy(false);
		}
	}
	return (
		<div className="bookmark-recovery">
			<button
				className="pill"
				type="button"
				aria-expanded={open}
				disabled={busy}
				onClick={() => (open ? reset() : setOpen(true))}
			>
				Recover guest bookmarks
			</button>
			{open && (
				<div aria-busy={busy}>
					{copied ? (
						<p role="status">
							Bookmarks added to Saved on this device. Check Cloud sync above
							for upload status.
						</p>
					) : !plan ? (
						<p>
							On a shared browser, guest bookmarks may belong to someone else.
							Only check your own bookmarks.
						</p>
					) : (
						<div role="status">
							{!ids?.length ? (
								<p>No guest bookmarks on this browser.</p>
							) : (
								<>
									<strong>
										{plan.additions.length}{" "}
										{plan.additions.length === 1 ? "bookmark" : "bookmarks"} to
										copy
									</strong>
									<p>{plan.duplicates} already saved</p>
									{plan.unavailable > 0 && (
										<p>{plan.unavailable} unavailable in the public catalog</p>
									)}
									{plan.additions.length > 0 && (
										<p>
											Copy to {reader.email}? Guest bookmarks stay on this
											browser. Notes, likes and reading history stay separate.
										</p>
									)}
								</>
							)}
						</div>
					)}
					{error && <p role="alert">{error}</p>}
					<div className="actions">
						{copied ? (
							<a
								className="primary"
								href="/profile?saved"
								onClick={(event) => {
									openLink(event);
									if (event.defaultPrevented) {
										reset();
										document
											.querySelector<HTMLElement>(
												".journal-cards .journal-card",
											)
											?.focus();
									}
								}}
							>
								View saved ideas
							</a>
						) : (
							(!plan || plan.additions.length > 0) && (
								<button
									type="button"
									className="primary"
									disabled={busy || reader.conflict}
									onClick={() => void check(!!plan)}
								>
									{busy
										? "Checking…"
										: plan
											? "Copy bookmarks"
											: "These are my bookmarks"}
								</button>
							)
						)}
						<button
							className="pill"
							type="button"
							disabled={busy}
							onClick={reset}
						>
							{copied || (plan && !plan.additions.length) ? "Done" : "Cancel"}
						</button>
					</div>
				</div>
			)}
		</div>
	);
}
