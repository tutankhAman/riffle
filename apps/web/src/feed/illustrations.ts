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
		"a-chair-for-the-crossing": "Board the ferry",
		"the-rain-inside-the-hall": "Go backstage",
		"the-smallest-piece-of-sky": "Climb to the roof",
		"salt-at-platform-six": "Open the case",
		"the-absent-bell": "Trace the sound",
		"the-ninth-portrait": "Look closer",
		"the-quiet-bid": "Join the auction",
		"the-back-row": "Take a seat",
		"the-blue-kitchen": "Compare the drawings",
		"the-island-court": "Hear the case",
		"a-museum-of-copies": "Enter the museum",
		"the-last-hour-shop": "Step inside",
		"the-blue-tiffin": "Count the boxes",
		"the-borrowed-stage": "Take the stage",
		"type-by-hand": "Visit the press",
		"swimming-at-sixty": "Dive in",
		"a-table-for-the-band": "Join the feast",
		"letters-from-the-wrong-balcony": "Read the letter",
		"the-supper-circle": "Pull up a chair",
		"the-saturday-bench": "Take a seat",
		"a-mile-of-ink": "Turn the page",
		"the-balcony-laboratory": "See what grew",
		"a-room-for-sound": "Listen closer",
		"the-rain-yard": "Follow the rain",
	}),
);
export function invitation(bookId: string) {
	return invitations.get(bookId) ?? "Read the story";
}
