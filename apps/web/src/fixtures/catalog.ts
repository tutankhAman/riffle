const crow = {
	id: "crow",
	title: "The Crow and the Pitcher",
	author: "Aesop",
	cover: "/crow.svg",
	genre: "Fable",
	hook: "A thirsty crow found a pitcher. The water was too low to reach.",
	question: "How did he get a drink?",
	action: "Find out how",
	audio: "/crow.wav",
	passage: {
		en: [
			"He dropped pebbles into the pitcher, one by one.",
			"The first pebble vanished with a plink. The next disappeared too. But each stone took up a little room, and slowly the water climbed the sides of the pitcher.",
			"By the time the sun reached the top of the sky, the crow could dip his beak into the cool water and drink.",
		],
		hi: [
			"उसने घड़े में एक-एक करके कंकड़ डालने शुरू किए।",
			"पहला कंकड़ टप से पानी में गायब हो गया। दूसरा भी डूब गया। हर कंकड़ ने थोड़ी जगह घेर ली और धीरे-धीरे पानी ऊपर चढ़ने लगा।",
			"दोपहर तक पानी इतना ऊपर आ गया कि कौआ अपनी चोंच डुबोकर ठंडा पानी पी सका।",
		],
	},
	access: "complete",
} as const;
const tide = {
	id: "tide",
	title: "A Field Guide to the Things the Sea Leaves Behind",
	author: "Riffle",
	cover: "/tide.svg",
	genre: "Short fiction",
	hook: "Every morning, the tide left a single shoe on the beach.",
	question: "Why were they all left feet?",
	action: "Follow the tide",
	audio: null,
	passage: {
		en: [
			"The right shoes were still in the window of a shop three miles up the coast.",
			"When the storm broke the warehouse doors, the sea took only the boxes marked L. For a week we matched the pairs on the pier.",
		],
	},
	access: "excerpt",
} as const;

export type Story = typeof crow | typeof tide;
const stories: readonly Story[] = [crow, tide];
export function createCatalog(
	scenario: "guest" | "returning" | "last" = "guest",
) {
	const initial = scenario === "guest" ? [] : [crow.id];
	const saved = new Set<string>(initial);
	return {
		feed: () => (scenario === "last" ? [tide] : stories),
		book: (id: string) => stories.find((story) => story.id === id),
		library: () => stories.filter((story) => saved.has(story.id)),
		save: (story: Story, value: boolean) => {
			if (value) saved.add(story.id);
			else saved.delete(story.id);
		},
		reset: () => {
			saved.clear();
			for (const id of initial) saved.add(id);
		},
	};
}
