export const maxAudioBytes = 1024 * 1024;
const formats = new Map([
	["audio/webm", "webm"],
	["audio/mp4", "mp4"],
	["audio/ogg", "ogg"],
]);

// Mounted behind the same origin and session checks as other private routes.
export function transcription(
	key: string | undefined,
	meter: (bytes: number) => Promise<void>,
	send: (request: Request) => Promise<Response> = (request) => fetch(request),
) {
	const attempts = new Map<string, number>();
	let reset = 0;
	return async (
		user: string,
		request: Request,
		note?: { vocabulary: string[] },
	) => {
		const fail = (status: number) => new Response(null, { status });
		if (!key) return fail(503);
		const type =
			request.headers
				.get("content-type")
				?.split(";")[0]
				?.trim()
				.toLowerCase() ?? "";
		const extension = formats.get(type);
		if (!extension) return fail(415);
		const size = Number(request.headers.get("content-length"));
		if (size > maxAudioBytes) return fail(413);
		if (!Number.isInteger(size) || size < 1) return fail(400);
		const audio = await request.arrayBuffer();
		if (audio.byteLength !== size) return fail(400);
		const now = Date.now();
		if (now >= reset) {
			attempts.clear();
			reset = now + 60000;
		}
		const used = attempts.get(user) ?? 0;
		if (used >= 10 || (!used && attempts.size >= 4096)) return fail(429);
		attempts.set(user, used + 1);
		const form = new FormData();
		form.set(
			"file",
			new Blob([audio], { type }),
			(note ? "note." : "answer.") + extension,
		);
		if (note) {
			if (note.vocabulary.length)
				form.set(
					"vocabulary",
					JSON.stringify(note.vocabulary.map((word) => ({ word }))),
				);
		} else {
			form.set("model", "saaras:v4");
			form.set("mode", "transcribe");
		}
		try {
			request.signal.throwIfAborted();
			await meter(size);
			const response = await send(
				new Request(
					note
						? "https://api.sarvam.ai/v2/dictate"
						: "https://api.sarvam.ai/speech-to-text",
					{
						method: "POST",
						headers: { "api-subscription-key": key },
						body: form,
						redirect: "error",
						signal: AbortSignal.any([
							request.signal,
							AbortSignal.timeout(15000),
						]),
					},
				),
			);
			if (!response.ok) return fail(502);
			const result = await response.json();
			const transcript = note ? result.text : result.transcript;
			if (typeof transcript !== "string" || transcript.length > 4000)
				return fail(502);
			return Response.json(
				{ transcript: transcript.trim() },
				{ headers: { "cache-control": "no-store" } },
			);
		} catch {
			return fail(502);
		}
	};
}
