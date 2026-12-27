import { expect, test } from "bun:test";
import { transcription, maxAudioBytes } from "./transcribe";

function clip(type = "audio/webm;codecs=opus", size = 4) {
	return new Request("https://reader.example/v1/recall/transcribe", {
		method: "POST",
		headers: { "content-type": type, "content-length": String(size) },
		body: new Uint8Array([1, 2, 3, 4]),
	});
}

test("Saaras receives only the recorded clip, model and mode and returns private editable text", async () => {
	const metered: number[] = [];
	const requests: Request[] = [];
	const transcribe = transcription(
		"server-key",
		async (bytes) => {
			metered.push(bytes);
		},
		async (request) => {
			requests.push(request);
			return Response.json({ transcript: "  मेरी बात  ", request_id: "hidden" });
		},
	);
	for (const type of ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"]) {
		const result = await transcribe("reader", clip(type));
		expect(result.status).toBe(200);
		expect(result.headers.get("cache-control")).toBe("no-store");
		expect(await result.json()).toEqual({ transcript: "मेरी बात" });
		const request = requests.pop()!;
		expect(request.url).toBe("https://api.sarvam.ai/speech-to-text");
		expect(request.redirect).toBe("error");
		expect(request.headers.get("api-subscription-key")).toBe("server-key");
		// Bun reparses WebM as video/webm by extension. Check the outgoing wire header.
		expect(await request.clone().text()).toContain(
			"Content-Type: " + type.split(";")[0],
		);
		const form = await request.formData();
		expect([...form.keys()].sort()).toEqual(["file", "mode", "model"]);
		expect(form.get("model")).toBe("saaras:v4");
		expect(form.get("mode")).toBe("transcribe");
		const file = form.get("file") as File;

		expect([...(await file.bytes())]).toEqual([1, 2, 3, 4]);
	}
	expect(metered).toEqual([4, 4, 4]);
});

test("Dictate sends only the clip and optional public vocabulary, and drops provider metadata", async () => {
	const sent: Request[] = [];
	const transcribe = transcription(
		"server-key",
		async () => {},
		async (request) => {
			sent.push(request);
			return Response.json({ text: "  एक विचार।  ", request_id: "private" });
		},
	);
	for (const vocabulary of [[], ["Bennet", "Netherfield"]]) {
		const res = await transcribe("reader-id", clip("audio/mp4"), {
			vocabulary,
		});
		expect(res.headers.get("cache-control")).toBe("no-store");
		expect(await res.json()).toEqual({ transcript: "एक विचार।" });
		const request = sent.pop()!;
		expect(request.url).toBe("https://api.sarvam.ai/v2/dictate");
		expect(request.redirect).toBe("error");
		const form = await request.formData();
		expect([...form.keys()].sort()).toEqual(
			vocabulary.length ? ["file", "vocabulary"] : ["file"],
		);
		const file = form.get("file") as File;
		expect(file.name).toBe("note.mp4");
		expect([...(await file.bytes())]).toEqual([1, 2, 3, 4]);
		if (vocabulary.length)
			expect(JSON.parse(String(form.get("vocabulary")))).toEqual(
				vocabulary.map((word) => ({ word })),
			);
	}
});

test("disabled, invalid and cancelled requests never invoke the provider", async () => {
	let calls = 0;
	const meter = async () => {
		calls++;
	};
	const send = async () => {
		calls++;
		return Response.json({});
	};
	const transcribe = transcription("key", meter, send);
	expect(
		(await transcription(undefined, meter, send)("reader", clip())).status,
	).toBe(503);
	expect((await transcribe("reader", clip("text/html"))).status).toBe(415);
	for (const size of [0, 3, maxAudioBytes + 1])
		expect((await transcribe("reader", clip("audio/mp4", size))).status).toBe(
			size > maxAudioBytes ? 413 : 400,
		);
	const controller = new AbortController();
	controller.abort();
	const request = new Request(clip(), { signal: controller.signal });
	expect((await transcribe("reader", request)).ok).toBe(false);
	expect(calls).toBe(0);
});

test("provider failures stay private and attempts are limited per reader", async () => {
	let calls = 0;
	const transcribe = transcription(
		"key",
		async () => {},
		async () => {
			calls++;
			if (calls === 1) throw Error("secret");
			if (calls === 2) return new Response("secret", { status: 429 });
			return Response.json({ transcript: 42 });
		},
	);
	for (let i = 0; i < 10; i++) {
		const result = await transcribe("a", clip());
		expect(result.status).toBe(502);
		expect(await result.text()).toBe("");
	}
	expect((await transcribe("a", clip())).status).toBe(429);
	expect((await transcribe("b", clip())).status).toBe(502);
	expect(calls).toBe(11);
});
