import type { createAuth } from "@riffle/auth/server";
import { comparisonClip } from "@riffle/ai/speech";
import {
	isNarrationLocale,
	type NarrationLocale,
} from "@riffle/core/languages";
import { tables, type Database } from "@riffle/db";
import { and, eq, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { eligible } from "./directory";
import { cloud } from "./cloud";
import { readingKey, meterReading } from "./readingBudget";
import prepared from "./comparisons.json" with { type: "json" };

const {
	editions,
	manifests,
	ideas,
	supports,
	segments,
	imports,
	translations,
} = tables;
const model = "sarvam-translate:v1";

export function comparisonKey(
	edition: string,
	block: number,
	start: number,
	end: number,
	text: string,
	source: NarrationLocale,
	target: NarrationLocale,
) {
	return new Bun.CryptoHasher("sha256")
		.update(
			JSON.stringify([model, edition, block, start, end, text, source, target]),
		)
		.digest("hex");
}
export function selectedText(text: string, start: number, end: number) {
	if (
		!Number.isInteger(start) ||
		!Number.isInteger(end) ||
		start < 0 ||
		end > text.length ||
		start >= end ||
		end - start > 2000
	)
		return;
	const input = text.slice(start, end);
	if (!input.trim() || /[\uD800-\uDFFF]/u.test(input)) return;
	return input;
}
export async function compareText(
	key: string,
	input: string,
	source: NarrationLocale,
	target: NarrationLocale,
	signal: AbortSignal,
	send: (request: Request) => Promise<Response> = (request) => fetch(request),
) {
	const result = await send(
		new Request("https://api.sarvam.ai/translate", {
			method: "POST",
			redirect: "error",
			headers: {
				"content-type": "application/json",
				"api-subscription-key": key,
			},
			body: JSON.stringify({
				model,
				input,
				source_language_code: source + "-IN",
				target_language_code: target + "-IN",
			}),
			signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
		}),
	);
	if (!result.ok) throw Error("Translate HTTP " + result.status);
	const { translated_text: text } = await result.json();
	if (typeof text !== "string" || !text.trim() || text.length > 12000)
		throw Error("Invalid translation");
	return text.trim();
}

export function comparisonRoutes(
	db: Database,
	auth: ReturnType<typeof createAuth>,
	origin: string,
) {
	const pending = new Map<string, Promise<string>>();
	const readers = new Map<string, number>();
	let reset = 0;
	return new Elysia().post(
		"/v1/reading/compare",
		async ({ request, server, body, status }) => {
			if (request.headers.get("origin") !== origin)
				return status(403, { error: "origin" });
			const { edition, block, start, end, target, idea } = body;
			if (!isNarrationLocale(target)) return status(400, { error: "language" });
			const owner = request.headers.get("x-reader");
			const user =
				owner || cloud
					? (await auth.api.getSession({ headers: request.headers }))?.user.id
					: undefined;
			if (
				owner &&
				(owner !== user ||
					request.headers.get("x-translation-consent") !== "sarvam")
			)
				return status(403, { error: "permission" });
			const [row] = owner
				? await db
						.select({
							text: sql<string>`${imports.blocks}->${block}::int->>'text'`,
							language: sql<string | null>`${imports.details}->>'language'`,
						})
						.from(imports)
						.where(
							and(
								eq(imports.id, edition),
								eq(imports.userId, owner),
								eq(imports.stage, "ready"),
							),
						)
				: await db
						.select({ text: segments.content, language: sql<string>`'en'` })
						.from(editions)
						.innerJoin(manifests, eq(manifests.editionId, editions.id))
						.innerJoin(ideas, eq(ideas.editionId, editions.id))
						.innerJoin(supports, eq(supports.ideaId, ideas.id))
						.innerJoin(segments, eq(segments.editionId, editions.id))
						.where(
							and(
								eligible,
								eq(editions.depth, "complete"),
								eq(editions.id, edition),
								eq(ideas.id, idea),
								eq(segments.ordinal, block),
							),
						)
						.limit(1);
			if (!row?.text) return status(404, { error: "unavailable" });
			const source = row.language ?? "en";
			const text = selectedText(row.text, start, end);
			if (!text || !isNarrationLocale(source) || target === source)
				return status(400, { error: "selection" });
			const key = comparisonKey(
				edition,
				block,
				start,
				end,
				text,
				source,
				target,
			);
			if (!owner) {
				// Preserve Austen’s use of fortune to mean wealth in the launch sample.
				const sample = prepared.find(
					(item) =>
						item.edition === edition &&
						item.block === block &&
						item.source === text,
				);
				if (sample && target !== "en") {
					const translation = sample.translations[target];
					return {
						text: translation,
						reviewed: true,
						recording: comparisonClip(edition, target, translation).file,
					};
				}
				const [hit] = await db
					.select({ value: translations.content })
					.from(translations)
					.where(
						and(eq(translations.key, key), eq(translations.edition, edition)),
					);
				if (hit?.value.text) return { text: hit.value.text };
			}
			if (cloud && !user) return status(401, { error: "sign_in" });
			const apiKey = readingKey();
			if (!apiKey) return status(503, { error: "disabled" });
			const reader = user ?? server?.requestIP(request)?.address ?? "local";
			if (Date.now() >= reset) {
				readers.clear();
				reset = Date.now() + 60000;
			}
			const count = readers.get(reader) ?? 0;
			if (count >= 15 || (!count && readers.size >= 4096))
				return status(429, { error: "limit" });
			readers.set(reader, count + 1);
			const translate = async (keyValue: string) => {
				request.signal.throwIfAborted();
				await meterReading(db, "translate", text.length, text.length * 2400);
				const output = await compareText(
					keyValue,
					text,
					source,
					target,
					request.signal,
				);
				if (!owner)
					await db
						.insert(translations)
						.values({ key, edition, content: { text: output } })
						.onConflictDoNothing();
				return output;
			};
			try {
				if (owner) return { text: await translate(apiKey) };
				const found = pending.get(key);
				if (found) return { text: await found };
				const task = translate(apiKey).finally(() => pending.delete(key));
				pending.set(key, task);
				return { text: await task };
			} catch {
				return status(503, { error: "unavailable" });
			}
		},
		{
			body: t.Object(
				{
					edition: t.String({ minLength: 1, maxLength: 100 }),
					idea: t.String({ minLength: 1, maxLength: 100 }),
					block: t.Integer({ minimum: 0, maximum: 49999 }),
					start: t.Integer({ minimum: 0, maximum: 192000 }),
					end: t.Integer({ minimum: 1, maximum: 192000 }),
					target: t.String({ maxLength: 4 }),
				},
				{ additionalProperties: false },
			),
		},
	);
}
