import { ArrowRight, Bookmark, BookOpen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { openLink } from "../navigation";
import tabby from "./stretching-tabby.webp";
import "./guestInvite.css";

const key = "riffle:guest-invite:v1";
let memory = "";
// Count distinct settled stories, even across trips into the reader.
function visit(id: string) {
	let saved = memory;
	try {
		saved = sessionStorage.getItem(key) ?? memory;
	} catch {
		/* Private browsing. */
	}
	if (saved === "shown") return false;
	const seen = new Set(saved.split("\n").filter(Boolean));
	if (seen.has(id)) return false;
	const invite = seen.size >= 4;
	seen.add(id);
	memory = invite ? "shown" : [...seen].join("\n");
	try {
		sessionStorage.setItem(key, memory);
	} catch {
		/* Keep the in-memory value. */
	}
	return invite;
}

export function GuestInvite({ story }: { story: string }) {
	const [visible, show] = useState(false);
	const dialog = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		if (visit(story)) show(true);
	}, [story]);
	useEffect(() => {
		const sheet = dialog.current;
		if (!visible || !sheet) return;
		sheet.showModal();
		return () => sheet.close();
	}, [visible]);
	if (!visible) return null;
	function dismiss() {
		dialog.current?.close();
		show(false);
	}
	return (
		<dialog
			ref={dialog}
			className="guest-invite"
			aria-labelledby="invite-title"
			onCancel={dismiss}
			onKeyDown={(event) => event.stopPropagation()}
			onClick={(event) => {
				if (event.target !== event.currentTarget) return;
				const bounds = event.currentTarget.getBoundingClientRect();
				if (
					event.clientY < bounds.top ||
					event.clientX < bounds.left ||
					event.clientX > bounds.right
				)
					dismiss();
			}}
		>
			<header>
				<div>
					<h2 id="invite-title">Four cards in!</h2>
					<p>Tell us what you like and we’ll find more stories for you.</p>
				</div>
				<img src={tabby} width="108" height="108" alt="" />
			</header>
			<ul>
				<li>
					<Bookmark aria-hidden="true" />
					Keep your saved reads in one place
				</li>
				<li>
					<BookOpen aria-hidden="true" />
					Pick up on any device
				</li>
			</ul>
			<footer>
				<button type="button" onClick={dismiss}>
					Continue as guest
				</button>
				{/* biome-ignore lint/a11y/useValidAnchor: This hash navigates to the signup route. */}
				<a href="/login/signup" onClick={openLink}>
					Sign up <ArrowRight aria-hidden="true" />
				</a>
			</footer>
		</dialog>
	);
}
