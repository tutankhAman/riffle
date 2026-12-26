// Explicit preload for the private-card browser test. Never load in the app.
if (
	process.env.SARVAM_API_KEY !== "test-only" ||
	!process.env.PUBLIC_ORIGIN?.startsWith("http://127.0.0.1:")
)
	throw Error("Requires an isolated local API with a dummy key");
const original = globalThis.fetch;
let rejectNext = true;
globalThis.fetch = async (url, init) => {
	if (String(url) === "https://api.sarvam.ai/v2/chat/completions") {
		const { model, messages } = JSON.parse(init.body);
		if (model !== "sarvam-105b") throw Error();
		// Exercise the same failed first batch and explicit retry on each platform.
		if (messages[0].content.includes("Include an overview")) {
			rejectNext = !rejectNext;
			if (!rejectNext)
				return Response.json({
					usage: { prompt_tokens: 600, completion_tokens: 17 },
					choices: [
						{ finish_reason: "stop", message: { content: '{"ideas":[]}' } },
					],
				});
		}
		const ideas = messages[1].content
			.split("\n")
			.filter((l) => /^\[\d+\] /.test(l))
			.map((_, block) => ({
				block,
				hook: messages[1].content.includes("Avoid previous hooks:")
					? "What happened next in part " + (block + 1) + "?"
					: [
							"What stopped at the garden gate?",
							"Why did the orchard fall silent?",
							"What hung above the bench?",
							"Who waited in the still garden?",
							"What did the bird find?",
						][block],
				setup: "The orchard fell silent beside the garden gate.",
				setupHi: "बगीचे के फाटक के पास सन्नाटा छा गया।",
				hookHi: "बगीचे के दरवाज़े पर कौन रुका?",
				reveal: "A small bird stopped at the gate.",
				topic: "The garden",
				prompt: "Where did the bird stop?",
				answer: "At the gate.",
			}));
		return Response.json({
			usage: { prompt_tokens: 1700, completion_tokens: 500 },
			choices: [
				{
					finish_reason: "stop",
					message: {
						content: JSON.stringify({
							overview: messages[0].content.includes("Include an overview")
								? {
										synopsis: "A moment of stillness in a quiet orchard.",
										author: "",
										genre: "fiction",
									}
								: undefined,
							ideas,
						}),
					},
				},
			],
		});
	}
	if (String(url).includes("sarvam")) throw Error();
	return original(url, init);
};
