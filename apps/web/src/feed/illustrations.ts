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
		"the-prince": "Read the argument",
		"pride-and-prejudice": "Read the scene",
		"alices-adventures-in-wonderland": "Follow Alice",
		"the-time-machine": "Travel ahead",
		"strange-case-of-dr-jekyll-and-mr-hyde": "Follow the clue",
		"the-hound-of-the-baskervilles": "Follow the clue",
		persuasion: "Read the scene",
		"the-art-of-money-getting": "Follow the money",
		"the-wealth-of-nations": "Follow the money",
		"the-principles-of-scientific-management": "See the trial",
		"as-a-man-thinketh": "Read the reflection",
		"how-to-live-on-24-hours-a-day": "Try the idea",
		"talks-to-teachers": "Explore the idea",
		"the-crowd": "Read the argument",
		"the-expression-of-the-emotions": "See the evidence",
		"on-the-origin-of-species": "See the evidence",
		"side-lights-on-astronomy": "Look closer",
		"the-chemical-history-of-a-candle": "See the experiment",
		meditations: "Read the reflection",
		"the-great-gatsby": "Follow the story",
		"jane-eyre": "Read the scene",
		"beyond-good-and-evil": "Read the argument",
	}),
);
export function invitation(bookId: string) {
	return invitations.get(bookId) ?? "Read the story";
}
