import { Recovery } from "../../errors/Recovery";
import {
	ArrowLeft,
	ArrowRight,
	Check,
	Copy,
	Eye,
	Link2,
	ShieldCheck,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { openLink } from "../../navigation";
import icon from "../../riffle-icon.svg";
import { demo, self } from "../model";
import type { JournalProps, Reader } from "../types";
import { Avatar } from "../ui";
import { JournalDialog } from "../JournalDialog";
import { useCopy, useLookup } from "./requests";
import { useSave } from "../useSave";
import "./invite.css";

function ReaderPass({ url, handle }: { url: string; handle: string }) {
	return (
		<div className="reader-pass">
			<div className="reader-ticket">
				<div className="reader-brand">
					<img src={icon} width="17" height="17" alt="" /> Riffle
				</div>
				<strong>Read with me</strong>
				<span>@{handle}</span>
			</div>
			<QRCodeSVG
				value={url}
				fgColor="#192f2a"
				marginSize={4}
				level="M"
				title="Scan to open this invitation"
			/>
		</div>
	);
}

function CopyLink({ url }: { url: string }) {
	const { field, result, copy } = useCopy(url);
	return (
		<div>
			<div className="invite-copy">
				<Link2 aria-hidden="true" />
				<input
					ref={field}
					aria-label="Invitation link"
					value={url}
					onFocus={(event) => event.currentTarget.select()}
					readOnly
				/>
				<button
					className="friends-primary"
					type="button"
					onClick={copy}
					aria-live="polite"
				>
					{result === "copied" ? (
						<>
							<Check aria-hidden="true" />
							Copied
						</>
					) : (
						<>
							<Copy aria-hidden="true" />
							Copy link
						</>
					)}
				</button>
			</div>
			{result === "manual" && (
				<p role="status">Copy the selected link from the field above.</p>
			)}
		</div>
	);
}

function LiveLink({ journal, dispatch }: JournalProps) {
	const [stage, setStage] = useState<"ready" | "confirm" | "replaced">("ready");
	const { save, saving, failed } = useSave(dispatch);
	const count = journal.referred.length;
	return (
		<div className="invite-live">
			{stage === "confirm" ? (
				<>
					<h3>Replace this link?</h3>
					<p>The current link and QR code will stop working.</p>
					{failed && (
						<p role="alert">
							Couldn’t replace the invitation. Please try again.
						</p>
					)}
					<div className="people-buttons">
						<button
							type="button"
							className="friends-secondary"
							onClick={() => setStage("ready")}
							disabled={saving}
						>
							Cancel
						</button>
						<button
							type="button"
							className="friends-primary"
							disabled={saving}
							onClick={async () => {
								if (await save({ type: "rotate" })) setStage("replaced");
							}}
						>
							{saving ? "Replacing…" : "Replace link"}
						</button>
					</div>
				</>
			) : (
				<>
					{stage === "replaced" && <p role="status">New invitation ready.</p>}
					<p>
						The first person to accept becomes your friend. Share this link
						privately with one reader.
					</p>
					<div className="invite-footer">
						<div>
							<div className="friends-kicker">Referrals</div>
							<p>
								{count === 1 ? "1 friend" : count + " friends"} joined by link
							</p>
						</div>
						<button
							type="button"
							className="friends-link"
							onClick={() => setStage("confirm")}
						>
							Replace link
						</button>
					</div>
				</>
			)}
		</div>
	);
}

export function Invite({
	journal,
	dispatch,
	onClose,
}: JournalProps & { onClose: () => void }) {
	const path =
		"/friends/join/" +
		(journal.live ? journal.live.inviteCode : demo().invitee.id);
	const url = new URL(path, location.origin).href;
	const joined = !journal.live && journal.referred.includes(demo().invitee.id);
	if (!journal.live && journal.blocked.includes(demo().invitee.id))
		return (
			<JournalDialog title="Invite a friend" onClose={onClose}>
				<p>Unblock {demo().invitee.name} to preview an invitation.</p>
				<a
					className="friends-secondary"
					href="/friends/people?sharing=blocked"
					onClick={openLink}
				>
					Manage blocked readers
				</a>
			</JournalDialog>
		);
	return (
		<JournalDialog title="Invite a friend" onClose={onClose}>
			<ReaderPass url={url} handle={self(journal).handle} />
			<CopyLink key={url} url={url} />
			{journal.live ? (
				<LiveLink journal={journal} dispatch={dispatch} />
			) : (
				<div className="invite-footer">
					<div>
						<div className="friends-kicker">Referrals</div>
						{joined ? (
							<p>{demo().invitee.name} joined through your link.</p>
						) : (
							<p>
								Preview as {demo().invitee.name}. No invitation will be sent.
							</p>
						)}
					</div>
					<a className="friends-secondary" href={path} onClick={openLink}>
						<Eye aria-hidden="true" /> Preview
					</a>
				</div>
			)}
		</JournalDialog>
	);
}

type JoinProps = JournalProps & { token?: string };

function Invitation({ journal, dispatch, token }: JoinProps) {
	const { saving, save, failed } = useSave(dispatch);
	const live = journal.live;
	const result = useLookup<{ reader: Reader | null }>(
		live && token ? "/invite/" + encodeURIComponent(token) : null,
	);
	if (live && token && result.isPending)
		return <p role="status">Checking this invitation…</p>;
	if (live && result.isError)
		return (
			<Recovery
				title="Couldn’t check this invitation"
				message="Check your connection and try opening the invitation again."
				retry={{ label: "Try again", run: () => void result.refetch() }}
			/>
		);
	const reader = live ? result.data?.reader : demo().invitee;
	if (!reader || journal.blocked.includes(reader.id))
		return (
			<Recovery
				title="Invitation unavailable"
				art="friends"
				message={
					live
						? "This link may have been used or replaced. Ask the sender for a new invitation."
						: "This reader is blocked."
				}
				destination={
					live
						? { href: "/friends/people", label: "Find readers" }
						: {
								href: "/friends/people?sharing=blocked",
								label: "Manage blocked readers",
							}
				}
			/>
		);
	const me = self(journal);
	if (reader.id === me.id)
		return (
			<>
				<h1>This is your invitation</h1>
				<p>Share it privately with the reader you’d like to add.</p>
				<a
					className="friends-primary"
					href="/friends/invite"
					onClick={openLink}
				>
					View my invitation
				</a>
			</>
		);
	const { id, name } = reader;
	const connected = journal.friends.includes(id);
	return (
		<>
			<div className="friends-kicker">
				{connected
					? "Invitation accepted"
					: live
						? "Invitation from @" + reader.handle
						: "Invitation preview · " + name}
			</div>
			<div className="join-avatars">
				<Avatar reader={me} size={80} />
				<Avatar reader={reader} size={80} />
			</div>
			{connected ? (
				<>
					<h1>You and {name} are friends</h1>
					<p>Pick your own books and count the days you both read.</p>
					<a
						href={"/friends/reader/" + id}
						className="friends-primary"
						onClick={openLink}
					>
						View {name}’s profile <ArrowRight aria-hidden="true" />
					</a>
				</>
			) : (
				<>
					<h1>{live ? name : "@" + me.handle} wants to read with you</h1>
					<p>
						See each other’s reading days and streaks. You choose whether to
						share titles and reading time.
					</p>
					{failed && (
						<p role="alert">
							Couldn’t accept this invitation. Please try again.
						</p>
					)}
					<button
						type="button"
						className="friends-primary"
						disabled={saving}
						onClick={async () => {
							if (
								!(await save({
									type: "join",
									id: live && token ? token : id,
								})) &&
								live
							)
								void result.refetch();
						}}
					>
						{saving ? "Accepting…" : "Accept invitation"}{" "}
						<ArrowRight aria-hidden="true" />
					</button>
					<a className="friends-link" href="/friends" onClick={openLink}>
						Maybe later
					</a>
				</>
			)}
		</>
	);
}

export function Join(props: JoinProps) {
	return (
		<div className="invite-preview">
			<a className="friends-link" href="/friends" onClick={openLink}>
				<ArrowLeft aria-hidden="true" /> Back to Friends
			</a>
			<section className="join-card" aria-live="polite">
				<Invitation key={props.token} {...props} />
			</section>
			<p className="join-disclosure">
				<ShieldCheck aria-hidden="true" />{" "}
				{props.journal.live
					? "Only accepted friends can see your reading activity."
					: "This preview only changes sample data on this device."}
			</p>
		</div>
	);
}
