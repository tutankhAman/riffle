import { allStories, type Story } from "@riffle/core/catalog";
import {
	attempt,
	reviewAt,
	type ReaderData,
	type Outcome,
} from "@riffle/core/library";

type Prompt = {
	en: string;
	hi: string;
	idea: RegExp;
	detail: RegExp;
	captured: string;
	missing: string;
	paragraph: number;
};
export const prompts: Record<Story["id"], Prompt> = {
	crow: {
		en: "How did the crow bring the water within reach?",
		hi: "कौए ने पानी अपनी पहुँच में कैसे लाया?",
		idea: /pebble|stone|rock|कंकड़|पत्थर/i,
		detail: /rais|ris[ei]|rose|higher|climb|displac|ऊपर|बढ़/i,
		captured: "The crow dropped stones into the pitcher.",
		missing: "The stones displaced water, raising its level.",
		paragraph: 2,
	},
	tide: {
		en: "Why did only left shoes wash ashore?",
		hi: "किनारे पर सिर्फ़ बाएँ जूते क्यों आए?",
		idea: /box|crate|बक्स|डिब्ब/i,
		detail: /left|marked|label|निशान|बाएँ|लिख/i,
		captured: "The sea carried away boxes of shoes.",
		missing: "Only boxes marked L were swept away.",
		paragraph: 2,
	},
	station: {
		en: "Who arranged Arun’s farewell, and whom did she find?",
		hi: "अरुण की विदाई किसने आयोजित की और किसे ढूँढ़ा?",
		idea: /daughter|बेटी/i,
		detail: /children|kid|बच्च/i,
		captured: "Arun’s daughter organized the farewell.",
		missing: "She found children he once helped aboard.",
		paragraph: 1,
	},
	bell: {
		en: "When did the rule tell Mira to put out the light?",
		hi: "नियम के अनुसार मीरा को बत्ती कब बुझानी थी?",
		idea: /bell|ring|घंट/i,
		detail: /twice|two|2|दो/i,
		captured: "The bell was the signal.",
		missing: "It had to sound twice.",
		paragraph: 2,
	},
	mirror: {
		en: "Why did the fishermen see extra lights?",
		hi: "मछुआरों को कई रोशनियाँ क्यों दिखीं?",
		idea: /ice|glacier|बर्फ़?|हिम/i,
		detail: /reflect|mirror|प्रतिबिंब|दर्पण|परछाई/i,
		captured: "Ice stood across the channel.",
		missing: "Its wall reflected the light.",
		paragraph: 3,
	},
	window: {
		en: "What did Mira add to the rule?",
		hi: "मीरा ने नियम में क्या जोड़ा?",
		idea: /lamp|lantern|लालटेन|दीप/i,
		detail: /landing|down|घाट|नीचे/i,
		captured: "Mira wrote to take the red lamp.",
		missing: "She took it down to the landing.",
		paragraph: 4,
	},
	capone: {
		en: "How did appearing honest pay off for Lustig?",
		hi: "ईमानदार दिखने से लस्टिग को क्या मिला?",
		idea: /reward|paid|gave|5,?000|इनाम|दिए/i,
		detail: /return|gave back|repaid|लौटा|वापस/i,
		captured: "Capone rewarded him.",
		missing: "He had returned the entire principal.",
		paragraph: 1,
	},
	david: {
		en: "What made David’s nose look different to the critic?",
		hi: "आलोचक को डेविड की नाक अलग क्यों लगी?",
		idea: /angle|view|mov|नज़र|कोण|जगह/i,
		detail: /dust|powder|धूल|चूर/i,
		captured: "The critic saw the nose from another angle.",
		missing: "Falling marble dust suggested the artist was working.",
		paragraph: 2,
	},
	party: {
		en: "Why did the party backfire for Fouquet?",
		hi: "फ़ूके का जश्न उस पर भारी क्यों पड़ा?",
		idea: /power|command|control|influence|शक्ति|प्रभाव|काबू/i,
		detail: /king|louis|राजा|लुई/i,
		captured: "The party revealed Fouquet’s influence.",
		missing: "The king saw how easily his minister commanded the room.",
		paragraph: 1,
	},
};
export function assess(story: Story, text: string) {
	const p = prompts[story.id];
	if (!p || !p.idea.test(text)) return "uncertain";
	return p.detail.test(text) ? "success" : "partial";
}

function scheduled(data: ReaderData, story: Story) {
	const entry = data.history[story.bookId];
	const read = entry?.finished[story.id];
	return reviewAt(read, entry?.attempts[story.id]);
}
export function nextReview(data: ReaderData, deferred?: ReadonlySet<string>) {
	return Math.min(
		...allStories.map((item) =>
			deferred?.has(item.id) ? Infinity : scheduled(data, item),
		),
	);
}
export function due(
	data: ReaderData,
	now: number,
	deferred?: ReadonlySet<string>,
) {
	const first = nextReview(data, deferred);
	return first <= now
		? allStories.find(
				(item) => !deferred?.has(item.id) && scheduled(data, item) === first,
			)
		: undefined;
}
export function complete(
	data: ReaderData,
	story: Story,
	outcome: Outcome,
	now: number,
): ReaderData {
	const entry = data.history[story.bookId];
	const at = scheduled(data, story);
	const read = entry?.finished[story.id];
	if (!entry || read === undefined || at > now) return data;
	const attempts = {
		...entry.attempts,
		[story.id]: attempt.parse({ outcome, delay: now - read }),
	};
	return {
		...data,
		history: { ...data.history, [story.bookId]: { ...entry, attempts } },
	};
}
export function statistics(data: ReaderData) {
	const groups = ["Under a day", "A day or more"].map((label) => ({
		label,
		assessed: 0,
		success: 0,
	}));
	let skipped = 0,
		uncertain = 0,
		assessed = 0;
	for (const entry of Object.values(data.history)) {
		for (const attempt of Object.values(entry.attempts)) {
			if (attempt.outcome === "skip") skipped++;
			else if (attempt.outcome === "uncertain") uncertain++;
			else {
				const group = groups[attempt.delay < 86400000 ? 0 : 1];
				if (group) {
					group.assessed++;
					if (attempt.outcome === "success") group.success++;
				}
				assessed++;
			}
		}
	}
	return { groups, skipped, uncertain, assessed };
}

// Preserve internal punctuation (for example, a decimal point) and negations.
function normalize(text: string) {
	return text
		.normalize()
		.toLowerCase()
		.trim()
		.replace(/\s+/gu, " ")
		.replace(/[.!?।]$/u, "");
}

export function matchesReference(answer: string, reference: string) {
	const target = normalize(reference);
	return target.length > 0 && normalize(answer) === target;
}
