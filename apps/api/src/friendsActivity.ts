export type Sharing = {
	time: boolean;
	books: boolean;
	leaderboard: boolean;
	reminders: boolean;
};
type Identity = { id: string; name: string; handle: string };
export type BookActivity = {
	days: Record<string, number>;
	at: number;
	completed: number | null;
	title: string;
	author: string;
	genre: string;
};
export type Activity = {
	books: BookActivity[];
	logs: { day: string; minutes: number }[];
};
const dayMs = 86400000;

// Offset follows Date.getTimezoneOffset. All subsequent math is on calendar
// dates, so crossing a daylight-saving boundary never drops a day.
export function calendar(now: number, offsetMinutes: number) {
	const local = new Date(now - offsetMinutes * 60000);
	const todayIndex = 35 + ((local.getUTCDay() + 6) % 7);
	const day = Math.floor(local.getTime() / dayMs);
	return { day, date: local.toISOString().slice(0, 10), todayIndex };
}

function ordinal(key: string) {
	const [year, month, day] = key.split("-").map(Number);
	if (!year || !month || !day) return Number.NaN;
	return Date.UTC(year, month - 1, day) / dayMs;
}

export function displayName(name: string) {
	return name.includes("@") ? "Reader" : name.trim().slice(0, 80) || "Reader";
}

type Reader = Identity & {
	avatar: number;
	personality: string;
	days: number[];
	streak: number;
	current: string | null;
	finished: string[];
	genres: string[];
	authors: Record<string, string>;
	sharing: Sharing;
};

export function portrait({ id, name, handle }: Identity): Reader {
	return {
		id,
		name: displayName(name),
		handle,
		avatar: Number.parseInt(id[0] ?? "", 16) || 0,
		personality: "Riffle reader",
		days: Array<number>(42).fill(0),
		streak: 0,
		current: null,
		finished: [],
		genres: [],
		authors: {},
		sharing: {
			time: false,
			books: false,
			leaderboard: false,
			reminders: false,
		},
	};
}

export function reading(
	profile: Identity,
	activity: Activity,
	today: ReturnType<typeof calendar>,
	sharing: Sharing,
	own = false,
) {
	const reader = portrait(profile);
	if (own) {
		reader.id = "you";
		reader.name = "You";
	}
	reader.sharing = sharing;
	const totals = new Map<number, number>();
	const genres = new Map<string, number>();
	const visible: BookActivity[] = [];
	for (const book of activity.books) {
		let total = 0;
		for (const [key, ms] of Object.entries(book.days)) {
			const day = ordinal(key);
			if (!(ms > 0 && day <= today.day)) continue;
			totals.set(day, (totals.get(day) ?? 0) + ms);
			total += ms;
		}
		if ((own || sharing.books) && (total || book.completed)) {
			visible.push(book);
			const genre = book.genre.replace(/^./, (s) => s.toUpperCase());
			genres.set(genre, (genres.get(genre) ?? 0) + total);
		}
	}
	for (const log of activity.logs) {
		const day = ordinal(log.day);
		totals.set(day, (totals.get(day) ?? 0) + log.minutes * 60000);
	}
	for (let i = 0; i <= today.todayIndex; i++) {
		const ms = totals.get(today.day - today.todayIndex + i);
		if (ms)
			reader.days[i] =
				own || sharing.time
					? Math.min(1440, Math.max(1, Math.round(ms / 60000)))
					: 1;
	}
	let cursor = totals.has(today.day) ? today.day : today.day - 1;
	while (totals.has(cursor--)) reader.streak++;
	if (reader.streak >= 7)
		reader.personality = reader.streak + " days and counting";
	const current = visible
		.filter((book) => !book.completed)
		.sort((a, b) => b.at - a.at)[0];
	reader.current = current?.title ?? null;
	reader.finished = visible
		.filter((book) => book.completed)
		.sort((a, b) => (b.completed ?? 0) - (a.completed ?? 0))
		.map((book) => book.title);
	reader.authors = Object.fromEntries(
		visible
			.filter((book) => book.completed || book === current)
			.map((book) => [book.title, book.author]),
	);
	reader.genres = [...genres]
		.sort((a, b) => b[1] - a[1])
		.slice(0, 3)
		.map(([genre]) => genre);
	return reader;
}

export function sharedDays(a: Reader, b: Reader) {
	return a.days.filter((value, i) => i >= 35 && value && b.days[i]).length;
}
