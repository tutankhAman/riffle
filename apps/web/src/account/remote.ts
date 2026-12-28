import { notebookKey } from "../notes/store";
import { authClient } from "@riffle/auth/client";
import { createClient, createQueries } from "@riffle/api-client";
import {
	applyEvent,
	eventInput,
	syncCatalog,
	snapshotSchema,
	type Snapshot,
	type ReaderEvent,
} from "@riffle/core/sync";
import { allStories, type Story } from "@riffle/core/catalog";
import type { Activity, ReaderData } from "@riffle/core/library";
import { getMany, keys, set, delMany, get } from "idb-keyval";
import { db, writeGuest } from "../library/storage";
import { currentData, showAccount, showGuest } from "../library/session";
import { changes, fromActivity, reference } from "./events";
import { clearMergedGuest } from "./guest";
import { account, type AccountPort } from "./port";

async function verifyIdentity(owner: string, status: number, actual?: string) {
	if (status !== 401 && status !== 403 && (!actual || actual === owner)) return;
	if (account instanceof Remote && account.owner === owner) {
		queries.clear();
		await showGuest();
	}
	throw new Error("Session changed");
}
const api = createClient(location.origin);
const queries = createQueries();
type Pending = { event: ReaderEvent; epoch: number; revision: number };
const prefix = (owner: string) => "pending:" + owner + ":";
async function pendingKeys(owner: string) {
	return (await keys(db)).filter(
		(key): key is string =>
			typeof key === "string" && key.startsWith(prefix(owner)),
	);
}
async function library(owner: string) {
	return queries.fetchQuery({
		queryKey: ["library", owner],
		queryFn: async () => {
			const response = await api.me.library.get();
			await verifyIdentity(owner, response.status, response.data?.userId);
			if (!response.data || response.data.userId !== owner)
				throw new Error("Session changed");
			return snapshotSchema.parse(response.data);
		},
	});
}
const updates = new BroadcastChannel("riffle-identity");
updates.onmessage = ({ data }) => {
	if (data?.type !== "photo") return location.reload();
	if (account instanceof Remote && account.owner === data.owner) {
		if (
			data.image !== null &&
			(typeof data.image !== "string" ||
				!/^\/v1\/me\/photo\?v=[a-f0-9-]+$/.test(data.image))
		)
			return;
		account.image = data.image;
		account.photoChanged();
	}
};
export class Remote implements AccountPort {
	private queue: Pending[] = [];
	private timer: number | undefined;
	private running: Promise<void> | undefined;
	private writes: Promise<void> = Promise.resolve();
	conflict = false;
	private get choicePending() {
		return this.queue.some(
			(p) =>
				p.revision !== this.confirmed.revision &&
				["likes", "saved", "taste"].includes(p.event.kind),
		);
	}
	private get warning() {
		return "Your account changed elsewhere. Choose which edits to keep.";
	}

	private confirmed: Snapshot;
	snapshot: Snapshot;
	constructor(
		readonly owner: string,
		readonly email: string,
		readonly name: string,
		initial: Snapshot,
		public image: string | null,
	) {
		this.snapshot = initial;
		this.confirmed = initial;
	}
	photoChanged() {
		this.notify(this.queue.length ? "Saving changes…" : "");
	}
	async changePhoto(photo?: Blob) {
		const response = await fetch("/v1/me/photo", {
			method: photo ? "PUT" : "DELETE",
			headers: { "x-riffle-owner": this.owner },
			...(photo ? { body: photo } : {}),
		});
		await verifyIdentity(this.owner, response.status);
		if (!response.ok) throw Error("Photo change failed");
		this.image = (await response.json()).image;
		updates.postMessage({
			type: "photo",
			owner: this.owner,
			image: this.image,
		});
		if (account === this) this.photoChanged();
	}
	private key(id: string) {
		return prefix(this.owner) + id;
	}
	private notify(message = "") {
		if (account === this)
			showAccount(this, this.conflict ? this.warning : message);
	}
	private replay() {
		if (!this.queue.length) {
			this.snapshot = this.confirmed;
			return;
		}
		const catalog = syncCatalog(allStories);
		this.snapshot = this.queue.reduce(
			(s, p) => applyEvent(s, p.event, catalog),
			this.confirmed,
		);
	}
	async start(revalidate = false, beforePublish?: () => void) {
		const saved = await getMany<Pending>(await pendingKeys(this.owner), db);
		this.queue = saved
			.filter((p): p is Pending => !!p && eventInput.safeParse(p.event).success)
			.sort((a, b) => a.event.at - b.event.at);
		// The consent screen may have stayed open while a different tab
		// signed out, revoked this session, or selected another account.
		if (revalidate) this.confirmed = await library(this.owner);
		await this.dropExpired();
		this.replay();
		this.conflict = this.choicePending;
		beforePublish?.();
		showAccount(
			this,
			this.conflict ? this.warning : this.queue.length ? "Saving changes…" : "",
		);
		if (this.queue.length) this.schedule();
	}
	private async dropExpired() {
		const stale = this.queue.filter((p) => p.epoch !== this.confirmed.epoch);
		this.queue = this.queue.filter((p) => p.epoch === this.confirmed.epoch);
		if (stale.length)
			await delMany(
				stale.map((p) => this.key(p.event.id)),
				db,
			);
	}
	private schedule() {
		if (this.timer !== undefined || this.conflict) return;
		this.timer = window.setTimeout(() => {
			this.timer = undefined;
			void this.flush().catch(() =>
				this.notify("Sync paused. Retry when online or sign in again."),
			);
		}, 1200);
	}
	private enqueue(event: ReaderEvent) {
		const pending = {
			event,
			epoch: this.confirmed.epoch,
			revision: this.confirmed.revision,
		};
		this.snapshot = applyEvent(this.snapshot, event);
		this.queue.push(pending);
		this.writes = this.writes
			.then(() => set(this.key(event.id), pending, db))
			.catch(() =>
				this.notify("Device storage unavailable. Keep this tab open."),
			);
		if (!this.conflict) this.notify("Saving changes…");
		this.schedule();
	}
	localWrites() {
		return this.writes;
	}
	change(before: ReaderData, after: ReaderData) {
		for (const event of changes(before, after)) this.enqueue(event);
	}
	activity(story: Story, event: Activity) {
		this.enqueue(fromActivity(story, event));
	}
	position(story: Story, paragraph?: number) {
		this.enqueue(
			paragraph
				? { ...reference(story), kind: "position", paragraph }
				: { ...reference(story), kind: "mode" },
		);
	}
	async report(story: Story, paragraph: number, reason: string) {
		const response = await api.reports.post({
			owner: this.owner,
			idea: story.id,
			paragraph,
			reason,
		});
		await verifyIdentity(this.owner, response.status);
		if (response.error) throw new Error("Report not saved");
	}
	private envelope() {
		return {
			owner: this.owner,
			revision: this.confirmed.revision,
			epoch: this.confirmed.epoch,
		};
	}
	private async send() {
		let retries = 0;
		let rejected = false;
		while (this.queue.length && account === this) {
			if (this.conflict) throw new Error("Resolve pending conflict");
			await this.writes;
			const batch = this.queue.slice(0, 100);
			const response = await api.me.events.post({
				...this.envelope(),
				events: batch.map((p) => p.event),
			});
			await verifyIdentity(this.owner, response.status, response.data?.userId);
			if (response.status === 409) {
				if (++retries > 3) throw new Error("Too many concurrent changes");
				this.confirmed = await library(this.owner);
				await this.dropExpired();
				this.replay();
				if (
					this.queue.some((p) =>
						["likes", "saved", "taste"].includes(p.event.kind),
					)
				) {
					this.conflict = true;
					this.notify(
						"Your account changed elsewhere. Choose which edits to keep.",
					);
					throw new Error("Conflict");
				}
				continue;
			}
			if (!response.data || response.data.userId !== this.owner)
				throw new Error("Sign in again");
			this.confirmed = snapshotSchema.parse(response.data);
			await delMany(
				batch.map((p) => this.key(p.event.id)),
				db,
			);
			this.queue.splice(0, batch.length);
			this.replay();
			if (response.data.invalid.length) rejected = true;
		}
		this.notify(rejected ? "Some activity was rejected." : "");
	}
	flush() {
		this.running ??= this.send().finally(() => {
			this.running = undefined;
		});
		return this.running;
	}
	async refresh() {
		await this.flush();
		const latest = await library(this.owner);
		if (
			account !== this ||
			this.queue.length ||
			latest.revision < this.confirmed.revision
		)
			return;
		this.confirmed = latest;
		this.replay();
		this.notify();
	}
	async resolve(keep: boolean) {
		if (!keep) {
			await this.writes;
			const discarded = this.queue.filter((p) =>
				["likes", "saved", "taste"].includes(p.event.kind),
			);
			await delMany(
				discarded.map((p) => this.key(p.event.id)),
				db,
			);
			this.queue = this.queue.filter((p) => !discarded.includes(p));
			this.replay();
		}
		this.conflict = false;
		await this.flush();
	}
	async erase(book?: string) {
		await this.flush();
		const result = await api.me.history.delete({
			...this.envelope(),
			...(book ? { book } : {}),
		});
		await verifyIdentity(this.owner, result.status, result.data?.userId);
		if (!result.data) throw new Error("History changed");
		this.confirmed = snapshotSchema.parse(result.data);
		await this.dropExpired();
		this.replay();
		this.notify();
		updates.postMessage("deleted");
	}
	async merge(choice: "guest" | "account", guest: Snapshot) {
		if (account || currentData() !== guest.data)
			throw new Error("Guest history changed before sync");
		const mergeKey = "merge:" + this.owner;
		const serialized = JSON.stringify({
			data: guest.data,
			choice,
			epoch: this.confirmed.epoch,
			positions: Object.values(guest.positions).map((p) => [p.id, p.paragraph]),
			modes: Object.values(guest.modes).map((p) => p.id),
		});
		const digest = Array.from(
			new Uint8Array(
				await crypto.subtle.digest(
					"SHA-256",
					new TextEncoder().encode(serialized),
				),
			),
		).join("-");
		const previous = await get<{ id: string; digest: string }>(mergeKey, db);
		const id = previous?.digest === digest ? previous.id : crypto.randomUUID();
		await writeGuest((store) => store.put({ id, digest }, mergeKey));
		if (account || currentData() !== guest.data)
			throw new Error("Guest history changed before sync");
		const result = await api.me.merge.post({
			...this.envelope(),
			guest,
			consent: true,
			choice,
			id,
		});
		await verifyIdentity(this.owner, result.status, result.data?.userId);
		if (
			!result.data ||
			result.data.userId !== this.owner ||
			(!result.data.accepted.includes(id) &&
				!result.data.duplicates.includes(id))
		)
			throw new Error("Merge failed");
		this.confirmed = snapshotSchema.parse(result.data);
		this.replay();
		if (
			currentData() !== guest.data ||
			!(await clearMergedGuest(guest, mergeKey, id))
		)
			throw new Error("Guest history changed during sync");
		// Drop the old snapshot even if activating the account subsequently fails.
		await showGuest();
	}
}
export async function readGuest() {
	const guest: Snapshot = {
		data: currentData(),
		positions: {},
		modes: {},
		revision: 0,
		epoch: 0,
	};

	const books = Object.keys(guest.data.history);
	const [positions, modes] = await Promise.all([
		getMany<{ id: string; paragraph: number }>(
			books.map((key) => "position:v1:" + key),
			db,
		),
		getMany<string>(
			books.map((key) => "mode:v1:" + key),
			db,
		),
	]);
	const at = Date.now();
	books.forEach((key, index) => {
		const point = positions[index];
		const card = modes[index];
		if (point) guest.positions[key] = { ...point, at };
		if (card) guest.modes[key] = { id: card, paragraph: 1, at };
	});
	return guest;
}
export async function identify() {
	const result = await authClient.getSession();
	if (!result.data) return;
	const { id, email, name, image } = result.data.user;
	return new Remote(
		id,
		email,
		name,
		await library(id),
		image?.startsWith("/v1/me/photo?v=") ? image : null,
	);
}
export async function restore() {
	try {
		await (await identify())?.start();
	} catch {
		queries.clear();
	}
}
export async function leave(password?: string) {
	if (!(account instanceof Remote)) return;
	const remote = account;
	await remote.refresh();
	if (account !== remote) throw new Error("Session changed");
	// Other tabs may have persisted events this instance hasn't seen yet.
	// Never remove them as part of a successful sign-out.
	if (!password && (await pendingKeys(remote.owner)).length) {
		showAccount(
			remote,
			"Pending edits remain. Sync other tabs or reload this page before signing out.",
		);
		return;
	}
	const result = password
		? await authClient.deleteUser({ password })
		: await authClient.signOut();
	if (result.error) throw new Error("Sign out failed");
	queries.clear();
	await showGuest();
	updates.postMessage("signed-out");
	await delMany(
		[
			...(password
				? [
						notebookKey("account:" + remote.owner),
						...(await pendingKeys(remote.owner)),
					]
				: []),
			"merge:" + remote.owner,
		],
		db,
	);
}
function refresh() {
	if (
		account instanceof Remote &&
		navigator.onLine &&
		document.visibilityState === "visible"
	) {
		const remote = account;
		void remote.refresh().catch(() => {
			if (remote === account && !remote.conflict)
				showAccount(remote, "Sync paused. Retry or sign in again.");
		});
	}
}
window.addEventListener("online", refresh);
window.addEventListener("focus", refresh);
