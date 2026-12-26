import { ProfilePhoto } from "./ProfilePhoto";
import { useAccountAction } from "./useAccountAction";
import { useState } from "react";
import { account } from "./port";
import { leave, Remote } from "./remote";
import { useSession } from "../library/session";

export default function Account() {
	const { sync } = useSession();
	const [uploading, setUploading] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const { busy, error, run } = useAccountAction();
	const remote = account instanceof Remote ? account : undefined;

	if (!remote) return null;
	return (
		<fieldset disabled={busy || uploading} className="account">
			{!deleting ? (
				<>
					<ProfilePhoto reader={remote} onBusy={setUploading} />
					<strong>{remote.email}</strong>
					<div role="status" className="fine">
						{sync || "Synced"}
					</div>
					<div className="actions">
						{remote.conflict ? (
							<>
								<button
									className="pill"
									type="button"
									onClick={() => run(() => remote.resolve(true))}
								>
									Keep local edits
								</button>
								<button
									className="pill"
									type="button"
									onClick={() => run(() => remote.resolve(false))}
								>
									Keep server edits
								</button>
							</>
						) : (
							<button
								type="button"
								className="pill"
								onClick={() => run(() => remote.refresh())}
							>
								Sync now
							</button>
						)}
						<button
							type="button"
							className="pill"
							onClick={() => run(() => leave())}
						>
							Sign out
						</button>
						<button
							type="button"
							className="pill"
							onClick={() => setDeleting(true)}
						>
							Delete account
						</button>
					</div>
				</>
			) : (
				<form
					onSubmit={(event) => {
						event.preventDefault();
						const form = new FormData(event.currentTarget);
						const password = String(form.get("password"));
						void run(() => leave(password));
					}}
				>
					<p>
						Deleting your account permanently removes saved ideas, preferences,
						reading history, profile photo, private books, recordings and active
						sessions. Enter your password to confirm.
					</p>
					<label>
						Password
						<input
							type="password"
							name="password"
							required
							minLength={12}
							autoComplete="current-password"
						/>
					</label>
					<div className="actions">
						<button type="submit" className="primary">
							Permanently delete account
						</button>
						<button
							className="pill"
							type="button"
							onClick={() => setDeleting(false)}
						>
							Cancel
						</button>
					</div>
				</form>
			)}
			{busy && <span role="status">Please wait…</span>}
			{error && <p role="alert">{error}</p>}
		</fieldset>
	);
}
