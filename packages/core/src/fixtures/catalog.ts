import { ledger } from "./ledger";
const crow = {
	id: "crow",
	bookId: "crow",
	format: "Curiosity",
	credit: "Retelling",
	title: "The Crow and the Pitcher",
	author: "Aesop",
	cover: "/crow.svg",
	genre: "Fable",
	hook: "A thirsty crow found a pitcher. The water was too low to reach.",
	question: "How did he get a drink?",
	action: "Find out how",

	passage: {
		en: [
			"He dropped pebbles into the pitcher, one by one.",
			"The first pebble vanished with a plink. The next disappeared too. But each stone took up a little room, and slowly the water climbed the sides of the pitcher.",
			"By the time the sun reached the top of the sky, the crow could dip his beak into the cool water and drink.",
		],
	},
	access: "complete",
} as const;
const tide = {
	id: "tide",
	bookId: "tide",
	format: "Curiosity",
	credit: "Original",
	title: "A Field Guide to the Things the Sea Leaves Behind",
	author: "Riffle",
	cover: "/tide.svg",
	genre: "Short fiction",
	hook: "Every morning, the tide left a single shoe on the beach.",
	question: "Why were they all left feet?",
	action: "Follow the tide",

	passage: {
		en: [
			"The right shoes were still in the window of a shop three miles up the coast.",
			"When the storm broke the warehouse doors, the sea took only the boxes marked L. For a week we matched the pairs on the pier.",
		],
	},
	access: "excerpt",
} as const;

const quote = {
	id: "bell",
	chapter: ledger[0].title,
	number: 1,
	quoteIndex: 1,
	bookId: "ledger",
	title: "The Lightkeeper’s Ledger",
	author: "Riffle",
	cover: "/bell.svg",
	genre: "Mystery",
	format: "Quote",
	credit: "Original",
	access: "complete",
	hook: ledger[0].paragraphs[1],
	question: "",
	action: "Open the ledger",

	passage: { en: ledger[0].paragraphs },
} as const;
const mini = {
	id: "station",
	bookId: "station",
	title: "The Last Train to Matheran",
	author: "Riffle",
	cover: "/station.svg",
	genre: "Short fiction",
	format: "Mini story",
	credit: "Original",
	access: "complete",
	hook: "For thirty years, Arun waved a green flag at the last train. On the night he retired, every window held a green handkerchief.",
	question: "",
	action: "Meet the passengers",

	passage: {
		en: [
			"His daughter had spent three months tracking down the children he used to help aboard.",
			"Now they were teachers, shopkeepers, parents. One had travelled two days to be on that train. As the last carriage passed, Arun reached for his flag and found he was still holding it to his heart.",
		],
	},
} as const;
const greene = {
	bookId: "power",
	title: "The 48 Laws of Power",
	author: "Robert Greene",
	genre: "Psychology",
	format: "Curiosity",
	credit: "Editorial retelling",
	access: "retelling",
} as const;
const stories = [
	crow,
	tide,
	quote,
	{
		...greene,
		id: "capone",
		chapter: "Law 12",
		cover: "/money.svg",
		hook: "A con man borrowed $50,000 from Al Capone. He gave it all back.",
		question: "So how did he profit?",
		action: "Follow the money",
		passage: {
			en: [
				"Capone gave him $5,000.",
				"Victor Lustig had promised to double the money. Returning the principal made his supposed failure look remarkably honest.",
			],
		},
	},
	mini,
	{
		...greene,
		id: "david",
		chapter: "Law 9",
		cover: "/marble.svg",
		hook: "Michelangelo was asked to fix David’s nose. He never touched it.",
		question: "Why did his critic think it looked better?",
		action: "Watch the trick",
		passage: {
			en: [
				"The critic moved.",
				"Michelangelo let marble dust fall while pretending to work. The new angle did the rest.",
			],
		},
	},
	{
		...greene,
		id: "party",
		chapter: "Law 1",
		cover: "/crown.svg",
		hook: "He threw a party fit for a king. Then the king had him arrested.",
		question: "What did Louis XIV see?",
		action: "Step inside the party",
		passage: {
			en: [
				"In Greene’s account, Nicolas Fouquet meant to honor Louis. Instead, the king saw how easily his minister could command the room.",
			],
		},
	},
] as const;
const chapters = [
	quote,
	{
		...quote,
		id: ledger[1].id,
		chapter: ledger[1].title,
		number: 2,
		hook: ledger[1].paragraphs[0],
		quoteIndex: 0,
		action: "Look across the channel",
		passage: { en: ledger[1].paragraphs },
	},
	{
		...quote,
		id: ledger[2].id,
		chapter: ledger[2].title,
		number: 3,
		hook: ledger[2].paragraphs[2],
		quoteIndex: 2,
		action: "Read the last line",
		passage: { en: ledger[2].paragraphs },
	},
] as const;
export type Card = {
	setup?: string;
	id: string;
	hook: string;
	hookHi: string;
	reveal: string;
	topic: string;
	prompt: string;
	answer: string;
};
export type DirectoryEntry = {
	id: string;
	bookId: string;
	title: string;
	author: string;
	genre: string;
	cover: string;
	access: "excerpt" | "complete";
	chapter: string;
	number: number;
	editionId: string;
	blockCount: number;
	bookSize: number;
	sourceOrdinal?: number;
	weight: number;
	totalWeight: number;
};
export type PreparedStory = DirectoryEntry &
	Card & {
		prepared: true;
		credit: "Original";
		format: "Curiosity";
		question: string;
		action: string;
		passage: {
			en: string[];
			continuation?: {
				start?: { block: number; offset: number } | undefined;
				block?: number;
				offset?: number;
				paragraphs: string[];
				next: number | null;
			};
		};
	};
export type FixtureStory = (typeof stories)[number] | (typeof chapters)[number];
export type Story = FixtureStory | PreparedStory;
export const allStories: Story[] = [...stories, ...chapters.slice(1)];
export function isPrepared(story: Story): story is PreparedStory {
	return "prepared" in story;
}
export function storyEdition(story: Story) {
	return isPrepared(story) ? story.editionId : story.bookId + "-v1";
}
export function makePrepared(entry: DirectoryEntry): PreparedStory {
	return {
		...entry,
		prepared: true,
		credit: "Original",
		format: "Curiosity",
		hook: "",
		hookHi: "",
		question: "",
		action: "Read the story",
		topic: "",
		prompt: "",
		answer: "",
		reveal: "",
		passage: { en: Array<string>(entry.blockCount).fill("") },
	};
}
const editions = new Map<string, PreparedStory[]>();
export function installDirectory(entries: readonly DirectoryEntry[]) {
	editions.clear();
	const selected = entries.map((entry) => makePrepared(entry));
	for (const story of selected) {
		const siblings = editions.get(story.editionId) ?? [];
		siblings.push(story);
		editions.set(story.editionId, siblings);
	}
	allStories.splice(0, allStories.length, ...selected);
	return selected;
}
export function bookOrder(story: Story): readonly Story[] {
	if (isPrepared(story)) return editions.get(story.editionId) ?? [story];
	if (story.bookId === "ledger") return chapters;
	if (story.bookId === "power") return [stories[6], stories[5], stories[3]];
	return [story];
}

export function sourceLabel(story: Story) {
	if (isPrepared(story))
		return story.chapter + (story.access === "excerpt" ? " · Excerpt" : "");
	if (story.access === "retelling") return story.chapter + " · Retelling only";
	if (story.access === "excerpt") return "Excerpt only";
	if (story.format === "Quote")
		return "Chapter " + story.number + " · " + story.chapter;
	return story.credit === "Original" ? "Complete story" : "Complete retelling";
}
export function createCatalog(
	scenario: "guest" | "returning" | "last" = "guest",
) {
	const initial = scenario === "guest" ? [] : [crow.id];
	const likes = new Set<string>();
	const saved = new Set<string>(initial);
	return {
		feed: (): readonly Story[] => (scenario === "last" ? [tide] : stories),
		liked: () => Array.from(likes),
		like: (story: Story, value: boolean) => {
			if (value) likes.add(story.bookId);
			else likes.delete(story.bookId);
		},
		book: (id: string) => allStories.find((story) => story.id === id),
		library: () => allStories.filter((story) => saved.has(story.id)),
		save: (story: Story, value: boolean) => {
			if (value) saved.add(story.id);
			else saved.delete(story.id);
		},
		reset: () => {
			saved.clear();
			likes.clear();
			for (const id of initial) saved.add(id);
		},
	};
}
