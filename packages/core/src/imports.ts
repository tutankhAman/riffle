import { narrationLocales } from "./languages";
import { z } from "zod";

export const genres = [
	"general",
	"fiction",
	"mystery",
	"romance",
	"philosophy",
	"psychology",
	"business",
	"self-improvement",
	"science",
	"history",
	"biography",
] as const;
const line = z
	.string()
	.trim()
	.max(160)
	.regex(/^[^\p{Cc}]*$/u);
export const bookDetails = z.strictObject({
	title: line.min(1),
	author: line,
	genre: z.enum(genres),
	language: z.union([z.enum(narrationLocales), z.literal("other")]),
	isbn: z.string().regex(/^(?:\d{9}[\dX]|\d{13})?$/),
	cover: z
		.string()
		.max(180000)
		.regex(/^(?:data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*)?$/),
	color: z.string().regex(/^#[a-f0-9]{6}$/i),
});
export type Details = z.infer<typeof bookDetails>;
export type PrivateIdea = {
	// Earlier batches stored only the question.
	setup?: string;
	setupHi?: string;
	block: number;
	quote: string;
	hook: string;
	hookHi: string;
	topic: string;
	reveal: string;
	prompt: string;
	answer: string;
	chapter: string;
};
export type CardSet = {
	status: "working" | "failed" | "ready";
	target: number;
	ideas: PrivateIdea[];
	synopsis: string;
	cost: number;
	reason?: string;
	through?: number;
};
export function cardCount(pages: number) {
	return pages < 50
		? 5
		: pages <= 100
			? 10
			: pages <= 200
				? 15
				: pages <= 400
					? 25
					: pages <= 600
						? 35
						: 45;
}
