import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { Prism, type Reflection } from "./prism";

const sample: Reflection = {
	source: "Two bells rang after dark.",
	prompt: "How many bells rang?",
	reference: "Two bells.",
	answer: "दो घंटियाँ।",
};
const options = {
	key: "mock-key",
	enabled: true,
	limit: "1",
	path: ":memory:",
};
function reply(
	choice = "success",
	confidence = 0.85,
	probs = { success: 0.9, partial: 0.07, incorrect: 0, uncertain: 0.03 },
) {
	return Response.json({
		model: "sarvam-prism",
		answers: {
			recall: { type: "choice", choice, confidence, probabilities: probs },
		},
		usage: { input_tokens: 125, output_tokens: 0 },
	});
}

test("one typed decision separates submitted text from instructions and returns only an outcome", async () => {
	let sent: RequestInit | undefined;
	let target = "";
	const prism = new Prism({
		...options,
		fetch: async (url, init) => {
			target = url;
			sent = init;
			return reply();
		},
	});
	try {
		expect(await prism.assess(sample)).toBe("success");
		expect(target).toBe("https://api.sarvam.ai/v2/systemone");
		expect(sent?.signal).toBeInstanceOf(AbortSignal);
		expect(sent?.redirect).toBe("error");
		expect(new Headers(sent?.headers).get("api-subscription-key")).toBe(
			options.key,
		);
		const body = JSON.parse(String(sent?.body));
		expect(body.model).toBe("sarvam-prism");
		expect(body.state).toEqual(sample);
		expect(Object.keys(body.questions)).toEqual(["recall"]);
		expect(body.questions.recall.type).toBe("choice");
		expect(Object.keys(body.questions.recall.criteria).sort()).toEqual([
			"incorrect",
			"partial",
			"success",
			"uncertain",
		]);
		expect(JSON.stringify(body.questions)).not.toContain(sample.answer);
		expect(prism.total()).toBe(625);
	} finally {
		prism.close();
	}
});

test("only confident factual contradictions are marked incorrect", async () => {
	const contrary = { ...sample, answer: "No bells rang." };
	const prism = new Prism({
		...options,
		fetch: async () =>
			reply("incorrect", 0.9, {
				success: 0,
				partial: 0,
				incorrect: 0.95,
				uncertain: 0.05,
			}),
	});
	try {
		expect(await prism.assess(contrary)).toBe("incorrect");
	} finally {
		prism.close();
	}
});

test("ambiguous, inconsistent, malformed and overlarge responses fall back without exposing text", async () => {
	const failures = [
		() =>
			reply("incorrect", 0.95, {
				success: 0,
				partial: 0,
				incorrect: 0.65,
				uncertain: 0.35,
			}),
		() =>
			reply("incorrect", 0.4, {
				success: 0,
				partial: 0,
				incorrect: 0.9,
				uncertain: 0.1,
			}),
		() =>
			reply("success", 0.25, {
				success: 0.5,
				partial: 0.28,
				incorrect: 0,
				uncertain: 0.22,
			}),
		() => reply("partial"),
		() =>
			reply("success", 1, {
				success: 1,
				partial: 1,
				incorrect: 0,
				uncertain: 1,
			}),
		() => new Response(sample.answer, { status: 402 }),
		() => new Response("x".repeat(20000)),
		() =>
			Response.json({
				answers: {},
				usage: { input_tokens: 999999, output_tokens: 0 },
			}),
		() => {
			throw new Error(sample.answer);
		},
	];
	for (const response of failures) {
		let calls = 0;
		const prism = new Prism({
			...options,
			fetch: async () => {
				calls++;
				return response();
			},
		});
		try {
			expect(await prism.assess(sample)).toBe("uncertain");
			expect(calls).toBe(1);
		} finally {
			prism.close();
		}
	}
});

test("disabled settings, invalid ceilings and invalid input do not spend", async () => {
	let calls = 0;
	const fetch = async () => {
		calls++;
		return reply();
	};
	for (const config of [
		{ enabled: false },
		{ key: "" },
		{ limit: "0" },
		{ limit: "" },
		{ limit: "-1" },
		{ limit: "Infinity" },
		{ limit: "1e3" },
		{ limit: "0.163839" },
		{ limit: "0.1234567" },
	]) {
		const prism = new Prism({ ...options, ...config, fetch });
		try {
			expect(await prism.assess(sample)).toBe("uncertain");
		} finally {
			prism.close();
		}
	}
	const prism = new Prism({ ...options, fetch });
	try {
		for (const answer of ["  ", "a".repeat(2001)])
			expect(await prism.assess({ ...sample, answer })).toBe("uncertain");
		expect(await prism.assess({ ...sample, source: "x".repeat(33000) })).toBe(
			"uncertain",
		);
		expect(calls).toBe(0);
	} finally {
		prism.close();
	}
});

test("two ledger connections reserve before dispatch and retain lost replies without saving answers", async () => {
	const dir = await mkdtemp(join(tmpdir(), "riffle-prism-"));
	const path = join(dir, "budget.sqlite");
	const cap = { ...options, path, limit: "0.165" };
	let calls = 0;
	const deferred = Promise.withResolvers<Response>();
	const a = new Prism({
		...cap,
		fetch: async () => {
			calls++;
			return deferred.promise;
		},
	});
	const b = new Prism({
		...cap,
		fetch: async () => {
			calls++;
			throw new Error(sample.answer);
		},
	});
	try {
		const pending = a.assess(sample);
		expect(await b.assess(sample)).toBe("uncertain");
		expect(calls).toBe(1);
		expect(b.total()).toBe(163840);
		deferred.resolve(
			reply("partial", 0.85, {
				success: 0.07,
				partial: 0.9,
				incorrect: 0,
				uncertain: 0.03,
			}),
		);
		expect(await pending).toBe("partial");
		expect(await b.assess(sample)).toBe("uncertain");
		expect(calls).toBe(2);
		expect(a.total()).toBe(164465);
		expect(await a.assess(sample)).toBe("uncertain");
		expect(calls).toBe(2);
		const audit = new Database(path, { readonly: true });
		try {
			const records = audit.query("select * from prism_calls").all();
			expect(records).toHaveLength(2);
			for (const value of Object.values(sample))
				expect(JSON.stringify(records)).not.toContain(value);
		} finally {
			audit.close();
		}
	} finally {
		deferred.resolve(reply());
		a.close();
		b.close();
		await rm(dir, { recursive: true, force: true });
	}
});

test("local rate limit stops the next call even with money remaining", async () => {
	let calls = 0;
	const prism = new Prism({
		...options,
		fetch: async () => {
			calls++;
			return reply();
		},
	});
	try {
		for (let i = 0; i < 120; i++) await prism.assess(sample);
		expect(await prism.assess(sample)).toBe("uncertain");
		expect(calls).toBe(120);
		expect(prism.total()).toBe(120 * 625);
	} finally {
		prism.close();
	}
});

test("an unrecognized model cannot release a reservation", async () => {
	const prism = new Prism({
		...options,
		fetch: async () =>
			Response.json({
				model: "other",
				usage: { input_tokens: 10, output_tokens: 0 },
			}),
	});
	try {
		expect(await prism.assess(sample)).toBe("uncertain");
		expect(prism.total()).toBe(163840);
	} finally {
		prism.close();
	}
});
