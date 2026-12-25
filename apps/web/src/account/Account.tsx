import { useState } from "react";
import { authClient } from "@riffle/auth/client";
import { account } from "./port";
import { identify, leave, Remote, readGuest } from "./remote";
import { useSession } from "../library/session";

export default function Account() {
	const { sync } = useSession();
	const [guest, setGuest] = useState<Remote["snapshot"]>();
	const [pending, setPending] = useState<Remote>();
	const [mode, setMode] = useState<"signin" | "create" | "delete">("signin");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const remote = account instanceof Remote ? account : undefined;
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
	async function join(choice?: "guest" | "account") {
		if (!pending || !guest) return;
		if (choice) await pending.merge(choice, guest);
		await pending.start(!choice);
		setPending(undefined);
		setGuest(undefined);
		setMode("signin");
	}
	return (
		<fieldset disabled={busy} className="account">
			{pending ? (
				<>
					<strong>Signed in as {pending.email}</strong>
					<p>
						Move this browser’s guest history, saved ideas and likes into your
						account? Merging clears the guest copy after sync. Existing account
						preferences stay.
					</p>
					{Object.entries(guest?.positions ?? {}).map(([book, value]) => (
						<div key={book}>
							Guest · {book} · {value.id} ¶ {value.paragraph}
						</div>
					))}
					{Object.entries(pending.snapshot.positions).map(([book, value]) => (
						<div key={book}>
							Account · {book} · {value.id} ¶ {value.paragraph}
						</div>
					))}
					<div className="actions">
						<button
							type="button"
							className="primary"
							onClick={() => run(() => join("account"))}
						>
							Merge · Keep account positions
						</button>
						<button
							type="button"
							className="pill"
							onClick={() => run(() => join("guest"))}
						>
							Merge · Keep guest positions
						</button>
						<button
							type="button"
							className="pill"
							onClick={() => run(() => join())}
						>
							Keep separate
						</button>
					</div>
				</>
			) : remote && mode !== "delete" ? (
				<>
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
							onClick={() => setMode("delete")}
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
						const email = String(form.get("email")),
							password = String(form.get("password"));
						void run(async () => {
							if (mode === "delete") {
								await leave(password);
								setMode("signin");
								return;
							}
							const result =
								mode === "create"
									? await authClient.signUp.email({
											email,
											password,
											name: "Reader",
										})
									: await authClient.signIn.email({ email, password });
							if (result.error) throw new Error("Sign-in failed");
							const next = await identify();
							if (!next) throw new Error("Missing account");
							setGuest(await readGuest());
							setPending(next);
						});
					}}
				>
					{mode === "delete" ? (
						<p>
							Deleting your account permanently removes saved ideas,
							preferences, reading history, private books, recordings and active
							sessions. Enter your password to confirm.
						</p>
					) : (
						<>
							<strong>
								{mode === "create"
									? "Create a reading account"
									: "Sync across devices"}
							</strong>
							<label>
								Email
								<input
									type="email"
									name="email"
									required
									autoComplete="email"
								/>
							</label>
						</>
					)}
					<label>
						Password
						<input
							type="password"
							name="password"
							required
							minLength={12}
							autoComplete={
								mode === "create" ? "new-password" : "current-password"
							}
						/>
					</label>
					<small>Use 12 or more characters.</small>
					<div className="actions">
						<button type="submit" className="primary">
							{mode === "delete"
								? "Permanently delete account"
								: mode === "create"
									? "Create account"
									: "Sign in"}
						</button>
						<button
							className="pill"
							type="button"
							onClick={() => setMode(mode === "signin" ? "create" : "signin")}
						>
							{mode === "delete"
								? "Cancel"
								: mode === "create"
									? "Sign in instead"
									: "Create account"}
						</button>
					</div>
				</form>
			)}
			{busy && <span role="status">Please wait…</span>}
			{error && <p role="alert">{error}</p>}
		</fieldset>
	);
}
