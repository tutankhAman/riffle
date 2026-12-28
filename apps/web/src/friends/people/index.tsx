import { username, validUsername } from "@riffle/core/username";
import {
	Ban,
	ChevronDown,
	UsersRound,
	Check,
	Copy,
	Ellipsis,
	Eye,
	Flame,
	Search,
	ShieldCheck,
	UserMinus,
	UserPlus,
	X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { goTo, openLink, useRoutePath } from "../../navigation";
import { friends, readersFor, self, streak } from "../model";
import type { JournalProps, Reader, Sharing } from "../types";
import {
	useCopy,
	useHandleSearch,
	useSuggestions,
	type SuggestedReader,
} from "./requests";
import { useSave } from "../useSave";
import { Avatar } from "../ui";
import { useJournalView } from "../view";
import { JournalDialog } from "../JournalDialog";
import "./people.css";

export { Invite, Join } from "./Invite";

const feedback = {
	request: (name: string) => "Friend request sent to " + name + ".",
	cancel: () => "Request cancelled.",
	accept: (name: string) => "You and " + name + " are friends.",
	decline: (name: string) => "Declined " + name + "’s request.",
	remove: (name: string) => name + " removed from friends.",
	block: (name: string) => name + " blocked.",
	unblock: (name: string) => name + " unblocked.",
};
type Respond = {
	send: (reader: Reader, type: keyof typeof feedback) => Promise<boolean>;
	saving: boolean;
};

function Identity({ reader, mutual = 0 }: { reader: Reader; mutual?: number }) {
	return (
		<span className="people-identity">
			<Avatar reader={reader} size={44} />
			<span>
				<strong>{reader.name}</strong>
				<small>@{reader.handle}</small>
				{mutual > 0 && (
					<small className="people-mutual">
						<UsersRound aria-hidden="true" />
						{mutual} mutual {mutual === 1 ? "friend" : "friends"}
					</small>
				)}
			</span>
		</span>
	);
}

function Friend({
	reader,
	count,
	respond,
}: {
	reader: Reader;
	count: number;
	respond: Respond;
}) {
	const [managing, manage] = useState(false);
	return (
		<li className="people-member">
			<a
				href={"/friends/reader/" + reader.id}
				onClick={openLink}
				aria-label={reader.name + (count ? ", " + count + "-day streak" : "")}
			>
				<Identity reader={reader} />
				{count > 0 && (
					<span className="people-streak">
						<Flame aria-hidden="true" />
						{count} <span>{count === 1 ? "day" : "days"}</span>
					</span>
				)}
			</a>
			<button
				type="button"
				className="friends-icon"
				aria-haspopup="dialog"
				aria-label={"Manage " + reader.name}
				onClick={() => manage(true)}
			>
				<Ellipsis aria-hidden="true" />
			</button>
			{managing && (
				<Manage
					reader={reader}
					onClose={() => manage(false)}
					respond={respond}
				/>
			)}
		</li>
	);
}

function Manage({
	reader,
	onClose,
	respond,
	pending = false,
}: {
	reader: Reader;
	onClose: () => void;
	respond: Respond;
	pending?: boolean;
}) {
	const [choice, choose] = useState<"remove" | "block" | null>(
		pending ? "block" : null,
	);
	const cancel = useRef<HTMLButtonElement>(null);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		if (choice) cancel.current?.focus();
	}, [choice]);
	const blocking = choice === "block";
	const action = blocking ? "Block reader" : "Remove friend";
	return (
		<JournalDialog
			title={choice ? action + "?" : "Manage friendship"}
			onClose={onClose}
		>
			<Identity reader={reader} />
			{choice ? (
				<>
					<p>
						{pending
							? "This will also decline their friend request."
							: "You’ll stop sharing reading stats and goals with " +
								reader.name +
								"."}
						{blocking &&
							" They won’t be able to add you again unless you unblock them."}
					</p>
					{failed && (
						<p role="alert">Couldn’t save this change. Please try again.</p>
					)}
					<div className="people-buttons">
						<button
							type="button"
							className="friends-secondary"
							ref={cancel}
							onClick={onClose}
						>
							Cancel
						</button>
						<button
							type="button"
							className="friends-primary people-confirm"
							disabled={respond.saving}
							onClick={async () => {
								setFailed(false);
								setFailed(!(await respond.send(reader, choice)));
							}}
						>
							{action}
						</button>
					</div>
				</>
			) : (
				<div className="people-options">
					<button type="button" onClick={() => choose("remove")}>
						<UserMinus aria-hidden="true" />
						Remove friend
					</button>
					<button type="button" onClick={() => choose("block")}>
						<Ban aria-hidden="true" />
						Block reader
					</button>
				</div>
			)}
		</JournalDialog>
	);
}

const settings: ReadonlyArray<[keyof Sharing, string]> = [
	["time", "Share reading time"],
	["books", "Share book titles"],
	["leaderboard", "Join the leaderboard"],
	["reminders", "Allow reading reminders"],
];

function focusSection(heading: HTMLElement | null) {
	heading?.focus({ preventScroll: true });
	heading?.scrollIntoView({ block: "start" });
}

function Privacy({
	journal,
	dispatch,
	respond,
}: JournalProps & { respond: Respond }) {
	const path = useRoutePath();
	useEffect(() => {
		const sharing = new URL(path, location.origin).searchParams.get("sharing");
		if (sharing === null) return;
		const blockedHeading =
			sharing === "blocked" ? document.getElementById("friends-blocked") : null;
		focusSection(blockedHeading ?? document.getElementById("friends-sharing"));
	}, [path]);
	const { save, saving, failed } = useSave(dispatch);
	const blocked = readersFor(journal).filter((reader) =>
		journal.blocked.includes(reader.id),
	);
	return (
		<section className="friends-panel people-privacy">
			<div className="friends-row">
				<h2 id="friends-sharing" tabIndex={-1}>
					Sharing & privacy
				</h2>
				<ShieldCheck aria-hidden="true" />
			</div>
			<p>
				Friends see your streak and reading days. Sharing titles also shows your
				genres and finished books. Your notes stay private.
			</p>
			{settings.map(([field, label]) => (
				<button
					type="button"
					role="switch"
					className="people-switch"
					aria-checked={journal.sharing[field]}
					key={field}
					disabled={saving}
					onClick={() =>
						void save({
							type: "share",
							field,
							enabled: !journal.sharing[field],
						})
					}
				>
					{label}
				</button>
			))}
			{failed && (
				<p role="alert">
					Couldn’t update your sharing settings. Please try again.
				</p>
			)}
			<a href="/friends/reader/you" onClick={openLink} className="friends-link">
				<Eye aria-hidden="true" /> Preview my profile
			</a>
			{blocked.length > 0 && (
				<>
					<h3 id="friends-blocked" tabIndex={-1}>
						Blocked readers
					</h3>
					{blocked.map((reader) => (
						<div className="people-member" key={reader.id}>
							<Identity reader={reader} />
							<button
								type="button"
								className="friends-link"
								aria-label={"Unblock " + reader.name}
								disabled={respond.saving}
								onClick={() => void respond.send(reader, "unblock")}
							>
								Unblock
							</button>
						</div>
					))}
				</>
			)}
		</section>
	);
}

function Request({ reader, respond }: { reader: Reader; respond: Respond }) {
	const [blocking, block] = useState(false);
	return (
		<div className="people-request">
			<div className="friends-row">
				<Identity reader={reader} />
				<button
					type="button"
					className="friends-icon"
					aria-label={"Block " + reader.name}
					aria-haspopup="dialog"
					onClick={() => block(true)}
				>
					<Ban aria-hidden="true" />
				</button>
			</div>
			<div className="people-buttons">
				<button
					className="friends-secondary"
					type="button"
					aria-label={"Decline " + reader.name}
					disabled={respond.saving}
					onClick={() => void respond.send(reader, "decline")}
				>
					Decline
				</button>
				<button
					className="friends-primary"
					type="button"
					aria-label={"Accept " + reader.name}
					disabled={respond.saving}
					onClick={() => void respond.send(reader, "accept")}
				>
					Accept
				</button>
			</div>
			{blocking && (
				<Manage
					reader={reader}
					respond={respond}
					onClose={() => block(false)}
					pending
				/>
			)}
		</div>
	);
}

function Suggestion({
	reader,
	mutual = 0,
	sent,
	respond,
}: {
	reader: Reader;
	mutual?: number;
	sent: boolean;
	respond: Respond;
}) {
	const [preview, show] = useState(false);
	const [failed, fail] = useState(false);
	return (
		<li className="people-member">
			{sent ? (
				<Identity reader={reader} />
			) : (
				<button
					type="button"
					className="people-preview"
					aria-label={"View " + reader.name}
					aria-haspopup="dialog"
					onClick={() => {
						fail(false);
						show(true);
					}}
				>
					<Identity reader={reader} mutual={mutual} />
				</button>
			)}
			{preview && !sent && (
				<JournalDialog title="Reader profile" onClose={() => show(false)}>
					<div className="people-preview-card">
						<Avatar reader={reader} size={88} />
						<strong>{reader.name}</strong>
						<small>@{reader.handle}</small>
						{mutual > 0 && (
							<span>
								{mutual} mutual {mutual === 1 ? "friend" : "friends"}
							</span>
						)}
					</div>
					<p>
						Once you’re friends, you can see each other’s reading streaks and
						set a shared goal.
					</p>
					{failed && (
						<p role="alert">Couldn’t send the request. Please try again.</p>
					)}
					<button
						type="button"
						className="friends-primary"
						disabled={respond.saving}
						onClick={async () => {
							if (await respond.send(reader, "request")) show(false);
							else fail(true);
						}}
					>
						<UserPlus aria-hidden="true" />
						Send friend request
					</button>
				</JournalDialog>
			)}
			<button
				className={sent ? "friends-link" : "friends-secondary"}
				type="button"
				aria-label={(sent ? "Cancel request to " : "Add ") + reader.name}
				disabled={respond.saving}
				onClick={() => void respond.send(reader, sent ? "cancel" : "request")}
			>
				{sent ? (
					"Cancel request"
				) : (
					<>
						<UserPlus aria-hidden="true" /> Add
					</>
				)}
			</button>
		</li>
	);
}

function Recommendations({
	readers,
	results,
	respond,
}: {
	readers: SuggestedReader[];
	results: ReturnType<typeof useSuggestions>;
	respond: Respond;
}) {
	const [expanded, expand] = useState(false);
	const preview = !expanded && readers.length > 3;
	const hasMore = preview || results.hasNextPage;
	return (
		<section
			className="friends-panel people-recommendations"
			aria-labelledby="suggestions-title"
		>
			<h2 id="suggestions-title">Suggested readers</h2>
			{readers.length > 0 && (
				<ul>
					{(preview ? readers.slice(0, 3) : readers).map((reader) => (
						<Suggestion
							key={reader.id}
							reader={reader}
							mutual={reader.mutual}
							respond={respond}
							sent={false}
						/>
					))}
				</ul>
			)}
			{results.isPending ? (
				<p role="status">Finding readers…</p>
			) : results.isError ? (
				<div className="people-retry">
					<p role="alert">Couldn’t load suggestions.</p>
					<button
						type="button"
						className="friends-link"
						onClick={() =>
							results.isFetchNextPageError
								? void results.fetchNextPage()
								: void results.refetch()
						}
					>
						Try again
					</button>
				</div>
			) : hasMore ? (
				<button
					className="friends-link people-more"
					type="button"
					disabled={results.isFetching}
					onClick={() => {
						if (preview) expand(true);
						else void results.fetchNextPage();
					}}
				>
					{results.isFetchingNextPage ? "Finding readers…" : "See more readers"}{" "}
					<ChevronDown aria-hidden="true" />
				</button>
			) : (
				!readers.length && (
					<div className="people-empty">
						<p>
							No suggestions right now. Find someone by username or send them a
							personal invitation.
						</p>
						<a
							href="/friends/invite"
							onClick={openLink}
							className="friends-secondary"
						>
							Invite a friend
						</a>
					</div>
				)
			)}
			<a
				className="friends-link people-visibility"
				href="/profile?edit"
				onClick={openLink}
			>
				<Eye aria-hidden="true" /> Manage my visibility
			</a>
		</section>
	);
}

function MyHandle({ handle }: { handle: string }) {
	const value = "@" + handle;
	const { field, result, copy } = useCopy(value);
	return (
		<div className="people-handle">
			<span>Your handle</span>
			<input
				ref={field}
				aria-label="Your handle"
				value={value}
				readOnly
				size={value.length}
				onFocus={(event) => event.currentTarget.select()}
			/>
			<button
				type="button"
				className="friends-link"
				onClick={copy}
				aria-label="Copy handle"
			>
				{result === "copied" ? (
					<Check aria-hidden="true" />
				) : (
					<Copy aria-hidden="true" />
				)}
				<span aria-live="polite">
					{result === "copied" ? "Copied" : "Copy"}
				</span>
			</button>
			{result === "manual" && (
				<span role="status">Copy the selected handle.</span>
			)}
		</div>
	);
}

export function People({ journal, dispatch }: JournalProps) {
	const [query, setQuery] = useJournalView("query", "");
	const [notice, notify] = useState("");
	const search = useRef<HTMLInputElement>(null);
	const path = useRoutePath();
	useEffect(() => {
		if (!new URL(path, location.origin).searchParams.has("requests")) return;
		if (query) {
			setQuery("");
			return;
		}
		goTo("/friends/people", true);
		requestAnimationFrame(() => {
			focusSection(
				document.getElementById("friends-requests") ?? search.current,
			);
		});
	}, [path, query, setQuery]);
	const term = username(query);
	const { save, saving } = useSave(dispatch);
	const respond: Respond = {
		saving,
		async send(reader, type) {
			const success = await save({ type, id: reader.id });
			if (success) notify(feedback[type](reader.name));
			return success;
		},
	};
	function matches(reader: Reader) {
		return (
			reader.name.toLowerCase().includes(term) || reader.handle.includes(term)
		);
	}
	const readers = readersFor(journal);
	const me = self(journal);
	const contacts = friends(journal).filter(matches);
	const incoming = readers.filter(
		(r) => journal.incoming.includes(r.id) && matches(r),
	);
	const results = useSuggestions(journal.live?.owner);
	// The journal updates immediately after every action. Exclude all its
	// readers, including pending and blocked ones, even on older pages.
	const seen = new Set(readers.map((r) => r.id));
	const recommendations: SuggestedReader[] = [];
	for (const page of results.data?.pages ?? []) {
		for (const candidate of page.readers) {
			if (!seen.has(candidate.id)) {
				seen.add(candidate.id);
				recommendations.push(candidate);
			}
		}
	}
	const lookup =
		journal.live &&
		validUsername.test(term) &&
		!readers.some((reader) => reader.handle === term) &&
		!recommendations.some((reader) => reader.handle === term);
	const result = useHandleSearch(lookup ? term : null);
	const outgoing = new Set(journal.outgoing);
	const suggestions = journal.live
		? [
				...(result.data?.readers ?? []).filter(
					(reader) => !seen.has(reader.id),
				),
				...readers.filter(
					(reader) => outgoing.has(reader.id) && matches(reader),
				),
				...(term ? recommendations.filter(matches) : []),
			]
		: readers.filter(
				(r) =>
					r.id !== me.id &&
					!journal.friends.includes(r.id) &&
					!journal.incoming.includes(r.id) &&
					!journal.blocked.includes(r.id) &&
					matches(r),
			);
	useEffect(() => {
		if (!notice) return;
		const timer = window.setTimeout(() => notify(""), 3000);
		return () => window.clearTimeout(timer);
	}, [notice]);
	return (
		<div className="people-layout">
			<div className="people-tools">
				<div className="people-search">
					<Search aria-hidden="true" />
					<input
						ref={search}
						type="search"
						value={query}
						onChange={(event) => setQuery(event.currentTarget.value)}
						aria-label="Find readers"
						placeholder={journal.live ? "Name or @username" : "Name or @handle"}
						autoCapitalize="none"
						autoComplete="off"
						spellCheck={false}
					/>
					{query && (
						<button
							className="friends-icon"
							type="button"
							aria-label="Clear search"
							onClick={() => {
								setQuery("");
								search.current?.focus();
							}}
						>
							<X aria-hidden="true" />
						</button>
					)}
				</div>
				<button
					className="friends-icon people-jump"
					type="button"
					aria-label="Sharing & privacy"
					aria-controls="friends-sharing"
					onClick={() =>
						focusSection(document.getElementById("friends-sharing"))
					}
				>
					<ShieldCheck aria-hidden="true" />
				</button>
				{journal.live && <MyHandle handle={me.handle} />}
			</div>
			{incoming.length > 0 && (
				<section className="friends-panel people-requests">
					<h2 id="friends-requests" tabIndex={-1}>
						Friend requests <span>{incoming.length}</span>
					</h2>
					{incoming.map((reader) => (
						<Request key={reader.id} reader={reader} respond={respond} />
					))}
				</section>
			)}
			<div className="friends-stack people-lists">
				{journal.live && !term && (
					<Recommendations
						readers={recommendations}
						results={results}
						respond={respond}
					/>
				)}
				{contacts.length > 0 && (
					<section className="friends-panel">
						<h2>
							My friends <span>{contacts.length}</span>
						</h2>
						<ul>
							{contacts.map((reader) => (
								<Friend
									key={reader.id}
									reader={reader}
									respond={respond}
									count={streak(reader, journal)}
								/>
							))}
						</ul>
					</section>
				)}
				{suggestions.length > 0 && (
					<section className="friends-panel">
						<h2>{journal.live && !term ? "Sent requests" : "Other readers"}</h2>
						<ul>
							{suggestions.map((reader) => (
								<Suggestion
									key={reader.id}
									reader={reader}
									respond={respond}
									sent={journal.outgoing.includes(reader.id)}
								/>
							))}
						</ul>
					</section>
				)}
				{lookup && result.isPending ? (
					<p role="status">Looking for this reader…</p>
				) : lookup && result.isError ? (
					<section className="friends-panel people-empty">
						<p role="alert">Couldn’t look up this username.</p>
						<button
							type="button"
							className="friends-secondary"
							onClick={() => void result.refetch()}
						>
							Try again
						</button>
					</section>
				) : (
					(!journal.live || !!term) &&
					!contacts.length &&
					!suggestions.length &&
					!incoming.length && (
						<section className="friends-panel people-empty">
							<h2>{term ? "No matching readers" : "Add your first friend"}</h2>
							<p>
								{journal.live
									? "Try a full @username or invite someone to read with you."
									: term
										? "Check the name or share an invitation."
										: "Invite a friend to start a reading goal together."}
							</p>
							<a
								href="/friends/invite"
								onClick={openLink}
								className="friends-secondary"
							>
								Invite a friend
							</a>
						</section>
					)
				)}
			</div>
			<Privacy journal={journal} dispatch={dispatch} respond={respond} />
			{createPortal(
				<div role="status" className="people-toast">
					{notice && (
						<>
							<Check aria-hidden="true" />
							{notice}
						</>
					)}
				</div>,
				document.body,
			)}
		</div>
	);
}
