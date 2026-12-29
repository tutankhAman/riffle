import { type Assessment, Prism } from "@riffle/ai/prism";
import { isNarrationLocale } from "@riffle/core/languages";
import { relatedReason } from "@riffle/core/weekly";
import { type Database, tables } from "@riffle/db";
import { editorialCopy } from "@riffle/db/editorial";
import { and, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { eligible } from "./directory";
import { translate } from "./translate";

const { ideas, editions, manifests, segments, supports } = tables;

async function recallSource(db: Database, id: string) {
	const [source] = await db
		.select({
			source: segments.content,
			edition: editions.id,
			reveal: supports.reveal,
			prompt: supports.prompt,
			reference: supports.answer,
		})
		.from(ideas)
		.innerJoin(editions, eq(editions.id, ideas.editionId))
		.innerJoin(manifests, eq(manifests.editionId, editions.id))
		.innerJoin(supports, eq(supports.ideaId, ideas.id))
		.innerJoin(
			segments,
			and(
				eq(segments.editionId, editions.id),
				eq(segments.ordinal, supports.ordinal),
			),
		)
		.where(and(eq(ideas.id, id), eligible))
		.limit(1);
	if (!source) return;
	const edit = editorialCopy(id);
	return {
		edition: source.edition,
		reveal: edit?.reveal ?? source.reveal,
		source: source.source,
		prompt: edit?.prompt ?? source.prompt,
		reference: edit?.answer ?? source.reference,
	};
}

export async function sourceFor(db: Database, id: string) {
	const row = await recallSource(db, id);
	if (!row) return;
	const { source, prompt, reference } = row;
	return { source, prompt, reference };
}

// Bound pressure from a single peer before touching the paid service.
// Do not trust forwarded addresses. The shared spending ceiling remains authoritative.
function peerLimit() {
	const peers = new Map<string, number>();
	let reset = 0;
	return (peer: string) => {
		const now = Date.now();
		if (now >= reset) {
			peers.clear();
			reset = now + 60000;
		}
		const used = peers.get(peer) ?? 0;
		if (used >= 10 || (!used && peers.size >= 4096)) return false;
		peers.set(peer, used + 1);
		return true;
	};
}
type Assessor = Pick<Prism, "assess"> & Partial<Pick<Prism, "close">>;
export function recallRoutes(
	db: Database,
	origin: string,
	assessor: Assessor = Prism.fromEnvironment(),
	localize = translate,
) {
	const allowed = peerLimit();
	return new Elysia()
		.onStop(() => assessor.close?.())
		.onError(({ code, status }) => {
			// Validation diagnostics can include the submitted answer. Keep them private.
			if (code === "VALIDATION" || code === "PARSE")
				return status(400, { error: "invalid_request" });
			return status(500, { error: "unavailable" });
		})
		.post(
			"/v1/recall/:idea/:locale",
			async ({ request, params: { idea, locale }, status, set }) => {
				set.headers["cache-control"] = "no-store";
				if (request.headers.get("origin") !== origin)
					return status(403, { error: "origin" });
				if (!isNarrationLocale(locale) || locale === "en")
					return status(400, { error: "invalid_request" });
				const row = await recallSource(db, idea);
				if (!row) return status(404, { error: "missing" });
				const reason = relatedReason(idea);
				// The model sometimes translates English JSON keys along with the values.
				const fields = {
					1: row.prompt,
					2: row.reference,
					3: row.reveal,
					...(reason ? { 4: reason } : {}),
				};
				try {
					const copy = await localize(
						db,
						{ edition: row.edition },
						fields,
						locale,
					);
					const fresh = await recallSource(db, idea);
					if (
						!fresh ||
						fresh.edition !== row.edition ||
						fresh.prompt !== row.prompt ||
						fresh.reference !== row.reference ||
						fresh.reveal !== row.reveal
					)
						return status(404, { error: "missing" });
					return {
						question: copy[1],
						captured: copy[2],
						missing: copy[3],
						...(reason ? { reason: copy[4] } : {}),
					};
				} catch {
					return status(503, { error: "unavailable" });
				}
			},
			{
				params: t.Object({
					idea: t.String({ pattern: "^[a-z0-9-]+$", maxLength: 80 }),
					locale: t.String({ minLength: 2, maxLength: 2 }),
				}),
			},
		)
		.post(
			"/v1/recall",
			async ({ request, server, set, status, body }) => {
				set.headers["cache-control"] = "no-store";
				if (request.headers.get("origin") !== origin)
					return status(403, { error: "origin" });
				if (!body.answer.trim())
					return status(400, { error: "invalid_request" });
				const input = await sourceFor(db, body.idea);
				if (!input) return status(404, { error: "missing" });
				let outcome: Assessment = "uncertain";
				if (allowed(server?.requestIP(request)?.address ?? "unknown")) {
					try {
						outcome = await assessor.assess({ ...input, answer: body.answer });
					} catch {
						outcome = "uncertain";
					}
					if (outcome !== "uncertain" && !(await sourceFor(db, body.idea)))
						return status(404, { error: "missing" });
				}
				return { outcome };
			},
			{
				body: t.Object(
					{
						idea: t.String({
							minLength: 1,
							maxLength: 80,
							pattern: "^[a-z0-9-]+$",
						}),
						answer: t.String({ minLength: 1, maxLength: 2000 }),
					},
					{ additionalProperties: false },
				),
				response: {
					200: t.Object({
						outcome: t.Union([
							t.Literal("success"),
							t.Literal("partial"),
							t.Literal("incorrect"),
							t.Literal("uncertain"),
						]),
					}),
					400: t.Object({ error: t.String() }),
					403: t.Object({ error: t.String() }),
					404: t.Object({ error: t.String() }),
				},
			},
		);
}
