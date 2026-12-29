import { ArrowRight } from "lucide-react";
import { useEffect, useRef } from "react";
import { openLink } from "../navigation";
import icon from "../riffle-icon.svg";
import tabby from "./stretching-tabby.webp";
import "./guestInvite.css";

export function GuestInvite({ dismiss }: { dismiss: () => void }) {
	const dialog = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const sheet = dialog.current;
		if (!sheet) return;
		sheet.showModal();
		return () => sheet.close();
	}, []);
	return (
		<dialog
			ref={dialog}
			className="guest-invite"
			aria-labelledby="invite-title"
			aria-describedby="invite-copy"
			onCancel={dismiss}
			onKeyDown={(event) => event.stopPropagation()}
		>
			<div className="invite-brand">
				<img width="25" height="25" src={icon} alt="" />
				Riffle
			</div>
			<header>
				<h2 id="invite-title">
					Keep your
					<br />
					place.
				</h2>
				<img src={tabby} width="144" height="144" alt="" />
			</header>
			<p id="invite-copy">
				Log in to sync your bookmarks and pick up where you left off on any
				device.
			</p>
			<a
				href="/login"
				onClick={(event) => {
					openLink(event);
					if (event.defaultPrevented) dismiss();
				}}
			>
				Log in <ArrowRight size={19} />
			</a>
			<button type="button" onClick={dismiss}>
				Continue as guest
			</button>
		</dialog>
	);
}
