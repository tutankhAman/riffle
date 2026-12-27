import type { NarrationLocale } from "@riffle/core/languages";
import {
	conversationQuestion,
	followUp,
	type ConversationLanguage,
} from "@riffle/core/conversation";
import { reviewAt } from "@riffle/core/library";
import type { Database } from "@riffle/db";
import { meterReading, readingLimit } from "./readingBudget";
import { sourceFor } from "./recall";
import { loadReader } from "./sync";

type VoiceConfig = {
	org: string;
	workspace: string;
	app: string;
	version: number;
	key: string;
};
export function voiceConfig(companion = false): VoiceConfig | undefined {
	const env = process.env;
	const prefix = companion ? "RIFFLE_COMPANION_" : "RIFFLE_VOICE_";
	const org = env[prefix + "ORG"];
	const workspace = env[prefix + "WORKSPACE"];
	const app = env[prefix + "APP"];
	const version = Number(env[prefix + "VERSION"]);
	const key = env[prefix + "KEY"];
	const valid = (id: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(id);
	if (
		!process.env.CI &&
		readingLimit() >= 4200000 &&
		org &&
		workspace &&
		app &&
		key &&
		valid(org) &&
		valid(workspace) &&
		valid(app) &&
		Number.isSafeInteger(version) &&
		version > 0
	)
		return { org, workspace, app, version, key };
}

// Match the Voice Agents web SDK's CALL handshake, requesting the signed
// session on the server so the workspace key never reaches browser code.
export async function signConversation(
	config: VoiceConfig,
	question: string,
	language: NarrationLocale,
	signal: AbortSignal,
	send: (req: Request) => Promise<Response> = (req) => fetch(req),
) {
	const url =
		"https://apps.sarvam.ai/api/app-runtime/orgs/" +
		config.org +
		"/workspaces/" +
		config.workspace +
		"/apps/" +
		config.app +
		"/url?interaction_type=call&version=" +
		config.version;
	const response = await send(
		new Request(url, {
			headers: { "X-API-Key": config.key },
			redirect: "error",
			signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
		}),
	);
	if (!response.ok) throw Error("Voice session unavailable");
	const session = await response.json();
	if (typeof session.url !== "string" || !session.reference_id)
		throw Error("Invalid session");
	const socket = new URL(session.url);
	if (
		socket.protocol !== "wss:" ||
		!socket.hostname.endsWith(".sarvam.ai") ||
		socket.port ||
		socket.hash ||
		socket.username ||
		socket.password
	)
		throw Error("Untrusted session URL");
	// Do not re-encode the provider's signature.
	const params = new URLSearchParams({
		user_identifier: crypto.randomUUID(),
		user_identifier_type: "custom",
		input_sample_rate: "16000",
		output_sample_rate: "16000",
		interaction_type: "call",
	});
	return {
		url: session.url + (session.url.includes("?") ? "&" : "?") + params,
		question,
		followUp:
			language === "en" || language === "hi" ? followUp[language] : undefined,
		language,
	};
}

export function conversationService(db: Database) {
	const recent = new Map<string, number>();
	return async function start(
		reader: string,
		idea: string,
		language: ConversationLanguage,
		signal: AbortSignal,
	) {
		const config = voiceConfig();
		const fail = (status: number) => new Response(null, { status });
		if (!config) return fail(503);
		if (!conversationQuestion(idea, "?", language)) return fail(404);
		const { data } = await loadReader(db, reader);
		const book = data.history["pride-and-prejudice"];
		if (reviewAt(book?.finished[idea], book?.attempts[idea]) > Date.now())
			return fail(409);
		const source = await sourceFor(db, idea);
		const question =
			source && conversationQuestion(idea, source.prompt, language);
		if (!question) return fail(404);
		for (const [id, until] of recent)
			if (until <= Date.now()) recent.delete(id);
		if (recent.has(reader) || recent.size >= 4096) return fail(429);
		recent.set(reader, Date.now() + 60000);
		try {
			signal.throwIfAborted();
			// A committed 60-second maximum is also required on the provider.
			await meterReading(db, "voice", 60, 4200000);
			const session = await signConversation(
				config,
				question,
				language,
				signal,
			);
			return Response.json(session, {
				headers: { "cache-control": "no-store" },
			});
		} catch {
			return fail(503);
		}
	};
}
