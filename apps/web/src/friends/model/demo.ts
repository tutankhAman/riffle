import type { Journal, Reader } from "../types";

type Sample = Pick<
	Reader,
	"name" | "personality" | "current" | "finished" | "genres"
> & {
	// One digit per day in five-minute units. Each group starts on Monday.
	weeks: string;
};

function reader({ weeks, ...profile }: Sample, avatar: number): Reader {
	const name = profile.name.toLowerCase();
	return {
		...profile,
		id: name.replace(/ .*/, ""),
		handle: avatar ? name.replace(" ", "") : "alexreads",
		avatar,
		days: Array.from(weeks.replaceAll(" ", ""), (digit) => Number(digit) * 5),
	};
}

function buildDemo() {
	const me = reader(
		{
			name: "You",
			personality: "The curious explorer",
			weeks: "1012202 1303234 2130003 3214532 5301200 3406500",
			current: "The Secret Garden",
			finished: ["Walden", "Meditations", "The Odyssey", "Little Women"],
			genres: ["Classics", "Philosophy", "Nature"],
		},
		0,
	);

	const contacts: Sample[] = [
		{
			name: "Mira Shah",
			personality: "The midnight reader",
			weeks: "4143023 0424313 0352236 1054526 4418232 4365520",
			current: "Persuasion",
			finished: [
				"Little Women",
				"The Secret Garden",
				"Walden",
				"The Great Gatsby",
				"White Nights",
			],
			genres: ["Classics", "Romance", "Nature"],
		},
		{
			name: "Noah Park",
			personality: "The early bird",
			weeks: "2004310 1100540 3055241 0063501 3401122 5252400",
			current: "The Great Gatsby",
			finished: ["Meditations", "The Art of War", "Walden"],
			genres: ["Philosophy", "History", "Classics"],
		},
		{
			name: "Isha Rao",
			personality: "The deep thinker",
			weeks: "0245034 4622501 4404103 5003451 0414550 3300020",
			current: "Meditations",
			finished: ["The Odyssey", "Persuasion", "The Secret Garden"],
			genres: ["Philosophy", "Poetry"],
		},
		{
			name: "Leo Bennett",
			personality: "The weekend reader",
			weeks: "0004065 0000233 0013542 0003044 0150063 0050260",
			current: null,
			finished: ["White Nights", "Walden"],
			genres: ["Short fiction", "Nature"],
		},
		{
			name: "Anika Das",
			personality: "The time traveller",
			weeks: "1345002 0030452 0004423 5002032 0302006 0060400",
			current: "The Time Machine",
			finished: ["The Odyssey", "The Art of War"],
			genres: ["Science fiction", "History"],
		},
		{
			name: "Theo Chen",
			personality: "The nature lover",
			weeks: "0204030 0042035 1340030 4403200 5023000 2000050",
			current: "Walden",
			finished: ["The Secret Garden", "Meditations"],
			genres: ["Nature", "Philosophy"],
		},
		{
			name: "Sara Alam",
			personality: "The romantic",
			weeks: "0143005 3204000 0452003 4005002 0032542 0500000",
			current: "White Nights",
			finished: ["Persuasion", "Little Women", "The Great Gatsby"],
			genres: ["Classics", "Romance"],
		},
		{
			name: "Omar Diaz",
			personality: "The adventurer",
			weeks: "5004032 1325003 1400206 0200454 1200210 0003000",
			current: "The Odyssey",
			finished: ["The Time Machine"],
			genres: ["Adventure", "Science fiction"],
		},
		{
			name: "Ella Morgan",
			personality: "The rereader",
			weeks: "0020033 2300400 0060235 2002001 0003002 0000000",
			current: null,
			finished: ["Little Women", "The Secret Garden"],
			genres: ["Classics", "Family"],
		},
		{
			name: "Arjun Mehta",
			personality: "The strategist",
			weeks: "0003001 1320023 1004054 0433040 0031503 0025040",
			current: "The Art of War",
			finished: ["Meditations", "The Time Machine"],
			genres: ["History", "Philosophy"],
		},
		{
			name: "Zoe Reed",
			personality: "The storyteller",
			weeks: "2000541 3351221 0411002 3500014 1430543 1103500",
			current: "Little Women",
			finished: ["The Odyssey", "The Great Gatsby", "Persuasion"],
			genres: ["Family", "Romance"],
		},
		{
			name: "Lina Roy",
			personality: "The daydreamer",
			weeks: "0524326 0034520 0004210 2032514 4345023 4202540",
			current: "The Secret Garden",
			finished: ["White Nights"],
			genres: ["Classics", "Nature"],
		},
	];

	const invitee = reader(
		{
			name: "Sam Lee",
			personality: "The new reader",
			weeks: "0000000 0000000 0000000 0000000 0000000 0000000",
			current: null,
			finished: [],
			genres: [],
		},
		13,
	);

	const readers: readonly Reader[] = [
		me,
		...contacts.map((profile, i) => reader(profile, i + 1)),
		invitee,
		reader(
			{
				name: "Eli Bell",
				personality: "The philosopher",
				weeks: "0536200 4002023 0035042 2451000 1425345 0443400",
				current: "Meditations",
				finished: ["Walden", "The Art of War"],
				genres: ["Philosophy", "Nature"],
			},
			14,
		),
		reader(
			{
				name: "Maya Stone",
				personality: "The wanderer",
				weeks: "0134642 1063023 0211005 3021054 4005003 2100000",
				current: "The Odyssey",
				finished: ["The Time Machine", "White Nights"],
				genres: ["Adventure", "Classics"],
			},
			15,
		),
	];

	const initial: Journal = {
		earned: ["dawn", "stack", "sprout"],
		todayMinutes: 0,
		friends: [
			"mira",
			"noah",
			"isha",
			"leo",
			"anika",
			"theo",
			"sara",
			"omar",
			"ella",
		],
		incoming: ["arjun", "zoe"],
		outgoing: ["lina"],
		blocked: [],
		cheered: [],
		reminded: [],
		referred: [],
		goals: { mira: 5, noah: 5 },
		sharing: { time: false, books: false, reminders: true, leaderboard: true },
	};

	return { initial, me, readers, invitee };
}

const data =
	import.meta.env?.VITE_RIFFLE_LIVE !== "true" ||
	import.meta.env?.VITE_RIFFLE_FRIENDS === "demo"
		? buildDemo()
		: undefined;

export function demo() {
	if (!data) throw Error("Sample data unavailable in live Friends");
	return data;
}
