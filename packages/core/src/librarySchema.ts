import { narrationLocales, readerVoiceIds } from "./languages";
import { z } from "zod";
import { genres } from "./library";
export const tasteSchema = z.object({
	genres: z.array(z.enum(genres)),
	samples: z.array(z.string()),
	hindi: z.boolean(),
	narrateHindi: z.boolean().default(false),
	discoverLocale: z.enum(narrationLocales).optional(),
	narrationLocale: z.enum(narrationLocales).optional(),
	readerVoice: z.enum(readerVoiceIds).optional(),
	large: z.boolean(),
	introduced: z.boolean(),
	accountTour: z.int().min(0).max(7).optional(),
	walkthrough: z
		.array(z.enum(["browse", "open", "save", "turn"]))
		.max(4)
		.optional(),
});
export const attempt = z
	.object({
		outcome: z.enum(["skip", "uncertain", "partial", "incorrect", "success"]),
		delay: z.number().nonnegative(),
		incorrect: z.boolean().optional(),
	})
	.transform(({ outcome, delay, incorrect }) => {
		// Older clients accept partial as assessed but unsuccessful and ignore
		// extra fields. Normalize early snapshots and new events on the same path.
		if (outcome === "incorrect" || (outcome === "partial" && incorrect)) {
			return { outcome: "partial" as const, delay, incorrect: true };
		}
		return { outcome, delay };
	});
const timesByIdea = z.record(z.string(), z.int().nonnegative()).optional();
// Browser ranges use UTF-16 offsets. Source blocks contain at most 96,000 code points.
export const volumeOffset = z.int().min(0).max(192000).optional();
export const historySchema = z.object({
	last: z.string(),
	at: z.number(),
	readAt: z.number().optional(),
	skips: z.number(),
	visits: timesByIdea,
	listened: timesByIdea,
	previews: timesByIdea,
	seen: z.array(z.string()),
	volume: z
		.object({
			edition: z.string().max(80),
			at: z.int().nonnegative(),
			position: z.int().min(0).max(49999),
			offset: volumeOffset,
			weights: z.record(
				z.string().regex(/^(0|[1-9]\d{0,4})$/),
				z.int().min(1).max(96000),
			),
		})
		.optional(),
	attempts: z.record(z.string(), attempt).default({}),
	finished: z.record(z.string(), z.number()),
	days: z.record(z.string(), z.number()),
	completed: z.number().nullable(),
});
export const schema = z.object({
	taste: tasteSchema,
	likes: z.array(z.string()),
	ideaLikes: z.array(z.string()).optional(),
	saved: z.array(z.string()),
	history: z.record(z.string(), historySchema),
});
