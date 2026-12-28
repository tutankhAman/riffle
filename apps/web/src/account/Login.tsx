import { queueReaderTour } from "../reader/tourState";
import { flushSync } from "react-dom";
import { useAccountAction } from "./useAccountAction";
import { expandCard } from "./expandCard";
import { finishLogin, finishWelcome } from "../onboarding/enterDiscover";
import { Tastes } from "../onboarding/Tastes";
import { preloadGenreCovers } from "../onboarding/Genres";
import { useRef, useState, useEffect } from "react";
import { ArrowRight, Eye, EyeOff, Flame, Target, Trophy } from "lucide-react";
import { authClient } from "@riffle/auth/client";
import { minPasswordLength, signUpSchema } from "@riffle/auth/signup";
import { identify, readGuest, type Remote } from "./remote";
import { account, live } from "./port";
import { back, goTo } from "../navigation";
import icon from "../riffle-icon.svg";
import { BookSea } from "./BookSea";
import readingFriends from "./reading-friends.webp";
import tabby from "./sleeping-tabby.webp";
import "./login.css";

function PasswordField({
	create,
	confirm = false,
	invalid,
}: {
	create: boolean;
	confirm?: boolean;
	invalid: boolean;
}) {
	const [visible, setVisible] = useState(false);
	const Reveal = visible ? EyeOff : Eye;
	const name = confirm ? "confirmPassword" : "password";
	const id = "login-" + name;
	return (
		<>
			<label htmlFor={id}>{confirm ? "Confirm password" : "Password"}</label>
			<div className="login-input">
				<input
					id={id}
					type={visible ? "text" : "password"}
					name={name}
					autoComplete={create ? "new-password" : "current-password"}
					minLength={confirm ? undefined : minPasswordLength}
					required
					aria-invalid={invalid}
					aria-describedby={invalid ? "login-error" : undefined}
					placeholder={
						confirm
							? "Re-enter your password"
							: create
								? `At least ${minPasswordLength} characters`
								: "Enter your password"
					}
				/>
				<button
					type="button"
					aria-label={
						(visible ? "Hide " : "Show ") +
						(confirm ? "password confirmation" : "password")
					}
					onClick={() => setVisible(!visible)}
				>
					<Reveal aria-hidden="true" />
				</button>
			</div>
		</>
	);
}

function hasLibrary({ data }: Remote["snapshot"]) {
	return Boolean(
		Object.keys(data.history).length || data.saved.length || data.likes.length,
	);
}
export default function Login({
	friends,
}: {
	friends?: "overview" | "invitation";
}) {
	const card = useRef<HTMLFieldSetElement>(null);
	const [guest, setGuest] = useState<Remote["snapshot"]>();
	const [pending, setPending] = useState<Remote>();
	const [create, setCreate] = useState(location.pathname === "/login/signup");
	const [invalid, setInvalid] = useState<string>();
	const { busy, error, run, setError } = useAccountAction();

	useEffect(() => {
		if (account) {
			if (history.state?.riffle) history.back();
			else goTo("/profile", true);
		}
	}, []);

	async function join(choice?: "guest" | "account") {
		if (!pending || !guest) return;
		if (choice) await pending.merge(choice, guest);
		if (create) await pending.start(!choice);
		else await finishLogin(pending, !choice);
	}

	if (account) return null;
	if (create && pending && guest) {
		return (
			<Tastes
				first
				welcome
				reader={pending}
				taste={pending.snapshot.data.taste}
				stories={[]}
				busy={busy}
				error={error}
				guestLibrary={hasLibrary(guest)}
				apply={(taste, { merge, skip }) =>
					run(() =>
						finishWelcome(taste, skip, () => join(merge ? "guest" : undefined)),
					)
				}
			/>
		);
	}
	return (
		<>
			{!friends && <BookSea />}
			<fieldset ref={card} className="login-card" disabled={busy}>
				<div className="login-header">
					<div className="login-brand">
						<img width="28" height="28" src={icon} alt="" />
						Riffle
					</div>
					{!pending && (
						<div
							className="login-tabs"
							role="group"
							aria-label="Account access"
						>
							{["Log in", "Sign up"].map((label, index) => (
								<button
									type="button"
									key={label}
									aria-pressed={create === Boolean(index)}
									onClick={() => {
										setCreate(Boolean(index));
										setInvalid(undefined);
										setError("");
									}}
								>
									{label}
								</button>
							))}
						</div>
					)}
				</div>
				{pending ? (
					<div className="login-merge">
						<h1>Bring your reading history?</h1>
						<strong>Signed in as {pending.email}</strong>
						<p>
							You can move your reading history, saved ideas and likes from this
							browser to your account. After syncing, we’ll clear the guest copy
							and keep your account preferences.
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
								Merge using account progress
							</button>
							<button
								type="button"
								className="pill"
								onClick={() => run(() => join("guest"))}
							>
								Merge using guest progress
							</button>
							<button
								type="button"
								className="pill"
								onClick={() => run(() => join())}
							>
								Keep separate
							</button>
						</div>
					</div>
				) : (
					<form
						className={create ? "signup-form" : undefined}
						onInput={() => {
							if (error) {
								setInvalid(undefined);
								setError("");
							}
						}}
						onSubmit={(event) => {
							event.preventDefault();
							const form = new FormData(event.currentTarget);
							const signup = create
								? signUpSchema.safeParse(Object.fromEntries(form))
								: undefined;
							if (signup && !signup.success) {
								const issue = signup.error.issues[0]!;
								const field = String(issue.path[0]);
								setInvalid(field);
								setError(issue.message);
								const input = event.currentTarget.elements.namedItem(field);
								if (input instanceof HTMLInputElement) input.focus();
								return;
							}
							if (!live) {
								setError("Accounts are unavailable in this offline demo.");
								return;
							}
							void run(async () => {
								const result = signup
									? await authClient.signUp.email(signup.data)
									: await authClient.signIn.email({
											email: String(form.get("email")),
											password: String(form.get("password")),
										});
								if (result.error) {
									setError(
										create
											? "We couldn’t create your account. Check your email address or try logging in."
											: "We couldn’t log you in. Check your email and password and try again.",
									);
									return;
								}
								if (signup) {
									queueReaderTour(result.data.user.id);
									preloadGenreCovers();
								}
								const next = await identify();
								if (!next) throw new Error("Missing account");
								const previous = await readGuest();
								if (!signup && !hasLibrary(previous)) {
									await finishLogin(next, true);
									return;
								}
								if (signup && card.current) await expandCard(card.current);
								// Commit the white setup page in the same frame the expanding surface leaves.
								flushSync(() => {
									setGuest(previous);
									setPending(next);
								});
							});
						}}
					>
						<div className="login-intro">
							<h1 key={String(create)}>
								{friends ? (
									<>
										Read with
										<br />
										friends.
									</>
								) : create ? (
									<>
										Let’s get
										<br />
										reading.
									</>
								) : (
									<>
										One more
										<br />
										chapter?
									</>
								)}
							</h1>
							<img
								className="login-tabby"
								src={friends ? readingFriends : tabby}
								width="448"
								height="448"
								alt=""
								draggable={false}
							/>
						</div>
						{friends === "invitation" ? (
							<p className="friends-intro">
								{create
									? "Create an account to see who invited you and decide whether to join."
									: "Log in to see who invited you and decide whether to join."}
							</p>
						) : friends && !create ? (
							<ul className="friends-intro">
								<li>
									<Flame aria-hidden="true" />
									Compare reading streaks
								</li>
								<li>
									<Target aria-hidden="true" />
									Reach a weekly goal together
								</li>
								<li>
									<Trophy aria-hidden="true" />
									See where you rank this week
								</li>
							</ul>
						) : null}
						{create && (
							<>
								<label htmlFor="login-name">Name</label>
								<div className="login-input">
									<input
										id="login-name"
										type="text"
										autoComplete="name"
										name="name"
										required
										placeholder="Your name"
										aria-invalid={invalid === "name"}
										aria-describedby={
											invalid === "name" ? "login-error" : undefined
										}
									/>
								</div>
							</>
						)}
						<label htmlFor="login-email">Email</label>
						<div className="login-input">
							<input
								id="login-email"
								aria-invalid={invalid === "email"}
								aria-describedby={
									invalid === "email" ? "login-error" : undefined
								}
								type="email"
								autoComplete="email"
								name="email"
								required
								placeholder="you@example.com"
							/>
						</div>
						<PasswordField
							key={String(create)}
							create={create}
							invalid={invalid === "password"}
						/>
						{create && (
							<PasswordField
								create
								confirm
								invalid={invalid === "confirmPassword"}
							/>
						)}
						{error && (
							<p id="login-error" role="alert">
								{error}
							</p>
						)}
						<button className="login-submit" type="submit">
							{busy
								? create
									? "Creating account…"
									: "Logging in…"
								: create
									? "Create account"
									: "Log in"}
							<ArrowRight aria-hidden="true" />
						</button>
						{friends ? (
							<p className="friends-privacy">
								You choose what friends can see.
							</p>
						) : (
							<button className="login-guest" type="button" onClick={back}>
								Continue as guest
							</button>
						)}
					</form>
				)}
				{busy && (
					<span className={pending ? undefined : "sr-only"} role="status">
						Please wait…
					</span>
				)}
				{pending && error && <p role="alert">{error}</p>}
			</fieldset>
		</>
	);
}
