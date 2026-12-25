const prints = import.meta.glob<string>("./prints/*.webp", {
	eager: true,
	query: "?url",
	import: "default",
});

export function illustration(bookId: string) {
	return prints[`./prints/${bookId}.webp`];
}

const invitations = new Map(
	Object.entries({
		"the-adventures-of-sherlock-holmes": "Follow the clue",
		"the-prince": "Read the text",
		"pride-and-prejudice": "Read the scene",
		"alices-adventures-in-wonderland": "Follow Alice",
		"the-time-machine": "Travel ahead",
		"strange-case-of-dr-jekyll-and-mr-hyde": "Follow the clue",
		"the-hound-of-the-baskervilles": "Follow the clue",
		persuasion: "Read the scene",
		"the-art-of-money-getting": "Follow the cash",
		"the-wealth-of-nations": "Follow the cash",
		"the-principles-of-scientific-management": "See the trial",
		"as-a-man-thinketh": "Read the idea",
		"how-to-live-on-24-hours-a-day": "Try the idea",
		"talks-to-teachers": "Read the idea",
		"the-crowd": "Read the text",
		"the-expression-of-the-emotions": "Look closer",
		"on-the-origin-of-species": "Look closer",
		"side-lights-on-astronomy": "Look closer",
		"the-chemical-history-of-a-candle": "Look closer",
		meditations: "Read the idea",
		"the-great-gatsby": "Follow the story",
		"jane-eyre": "Read the scene",
		"beyond-good-and-evil": "Read the text",
	}),
);
export function invitation(bookId: string) {
	return invitations.get(bookId) ?? "Read the story";
}
