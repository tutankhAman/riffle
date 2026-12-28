export type Reader = {
	id: string;
	name: string;
	handle: string;
	personality: string;
	avatar: number;
	days: readonly number[];
	current: string | null;
	finished: readonly string[];
	genres: readonly string[];
	sharing?: Sharing;
	streak?: number;
	authors?: Record<string, string>;
};

export type Sharing = {
	time: boolean;
	books: boolean;
	reminders: boolean;
	leaderboard: boolean;
};

export const stampNames = [
	"dawn",
	"stack",
	"sprout",
	"cheer",
	"letter",
	"cup",
] as const;
export type StampName = (typeof stampNames)[number];

type JournalData = {
	earned: readonly StampName[];
	todayMinutes: number;
	friends: readonly string[];
	incoming: readonly string[];
	outgoing: readonly string[];
	blocked: readonly string[];
	cheered: readonly string[];
	reminded: readonly string[];
	goals: Readonly<Record<string, number>>;
	sharing: Sharing;
	referred: readonly string[];
};

type LiveReaders = {
	me: Reader;
	readers: readonly Reader[];
	todayIndex: number;
	inviteCode: string;
	date: string;
};

type Inbox = {
	cheersReceived: readonly string[];
	remindersReceived: readonly string[];
};

export type FriendsSnapshot = LiveReaders & { journal: JournalData & Inbox };

export type Journal = JournalData &
	Partial<Inbox> & {
		live?: LiveReaders & { owner: string };
	};

export type Action =
	| { type: "rotate" }
	| { type: "log"; minutes: number }
	| {
			type:
				| "request"
				| "cancel"
				| "accept"
				| "decline"
				| "remove"
				| "block"
				| "unblock"
				| "cheer"
				| "remind"
				| "join";
			id: string;
	  }
	| { type: "goal"; id: string; days: number }
	| { type: "share"; field: keyof Sharing; enabled: boolean }
	| { type: "reset" };

export type JournalProps = {
	journal: Journal;
	dispatch: (action: Action) => void | Promise<boolean>;
};

export type ReaderProps = JournalProps & { reader: Reader };
