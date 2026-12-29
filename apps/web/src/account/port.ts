import type { Activity, ReaderData } from "@riffle/core/library";
import type { Story } from "@riffle/core/catalog";
import type { Snapshot } from "@riffle/core/sync";

export const live = import.meta.env?.VITE_RIFFLE_LIVE === "true";
export interface AccountPort {
	readonly owner?: string;
	snapshot: Snapshot;
	email: string;
	name: string;
	image: string | null;
	changePhoto(photo?: Blob): Promise<void>;
	flush(): Promise<void>;
	localWrites?(): Promise<boolean>;
	change(before: ReaderData, after: ReaderData): void;
	activity(story: Story, event: Activity): void;
	position(story: Story, paragraph?: number): void;
	report(story: Story, paragraph: number, reason: string): Promise<void>;
	erase(book?: string): Promise<void>;
}
export let account: AccountPort | undefined;
export function bind(value: AccountPort | undefined) {
	account = value;
}

export const prepared = live && import.meta.env?.VITE_RIFFLE_CATALOG === "true";
