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
		meditations: "Read the reflection",
		"the-great-gatsby": "Follow the story",
		"jane-eyre": "Read the scene",
		"beyond-good-and-evil": "Read the argument",
	}),
);
export function invitation(bookId: string) {
	return invitations.get(bookId) ?? "Read the story";
}
