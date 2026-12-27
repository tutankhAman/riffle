export { localSpend, localCeiling } from "./localBudget";
import { localCeiling, withLocalBudget, openLedger } from "./localBudget";
import { Database } from "bun:sqlite";

// Micro-rupees. Count cached input at full price and allow another 20% for tax.
// A timed-out request may still be billed, so only a valid receipt releases funds.
function estimate(input: number, output: number) {
	return input * 12 + output * 30;
}
const context = 131072;
export class Ledger {
	private db: Database;
	private limit: number;
	private path: string;
	constructor(path: string, rupees: number) {
		this.path = path;
		this.limit = Math.floor(rupees * 1e6);
		if (!Number.isSafeInteger(this.limit) || this.limit <= 0)
			throw new Error("105B spending disabled");
		this.db = openLedger(
			path,
			`pragma busy_timeout=5000;
 create table if not exists calls(
 id integer primary key, book text not null,stage text not null,
 requested_at text default current_timestamp, max_output integer not null,
 amount integer not null, input integer,output integer)`,
		);
	}
	total() {
		return (
			this.db
				.query<{ amount: number }, []>(
					"select coalesce(sum(amount),0) amount from calls",
				)
				.get()?.amount ?? 0
		);
	}
	reserve(book: string, stage: string, maxOutput: number) {
		if (!Number.isInteger(maxOutput) || maxOutput < 1 || maxOutput > 16384)
			throw new Error("Invalid 105B output limit");
		const amount = estimate(context, maxOutput);
		return withLocalBudget(this.path, amount, () =>
			this.db
				.transaction(() => {
					if (this.total() + amount > this.limit)
						throw new Error("105B budget exhausted");
					return this.db.run(
						"insert into calls(book,stage,max_output,amount) values(?,?,?,?)",
						[book, stage, maxOutput, amount],
					).lastInsertRowid;
				})
				.immediate(),
		);
	}
	settle(
		id: number | bigint,
		{ input, output }: { input: number; output: number },
	) {
		if (
			!Number.isInteger(input) ||
			input <= 0 ||
			input > context ||
			!Number.isInteger(output) ||
			output < 0 ||
			this.db.run(
				"update calls set input=?,output=?,amount=? where id=? and input is null and max_output>=?",
				[input, output, estimate(input, output), id, output],
			).changes !== 1
		)
			throw new Error("Invalid or duplicate 105B receipt");
	}
	close() {
		this.db.close();
	}
}

export function speechLimit(policy: string | undefined) {
	const limit =
		policy === "unlimited" ? Number.MAX_SAFE_INTEGER : Number(policy);
	return Number.isSafeInteger(limit) && limit > 0 ? limit : 0;
}
// Separate character accounting for development speech. A missing policy
// always disables delivery. Retain attempts even when no audio arrives.
export function reserveSpeech(
	path: string,
	policy: string | undefined,
	asset: string,
	characters: number,
) {
	const ceiling = speechLimit(policy);
	if (ceiling <= 0 || !Number.isSafeInteger(characters) || characters < 1)
		throw Error("Development speech disabled");
	const db = new Database(path, { create: true, strict: true });
	try {
		db.exec(
			"pragma busy_timeout=5000;create table if not exists speech(asset text not null, characters integer not null, requested_at text default current_timestamp)",
		);
		db.transaction(() => {
			const tally = db
				.query<{ total: number }, []>(
					"select coalesce(sum(characters),0) total from speech",
				)
				.get()!;
			if (tally.total + characters > ceiling)
				throw Error("Speech budget exhausted");
			db.run("insert into speech(asset,characters) values(?,?)", [
				asset,
				characters,
			]);
		}).immediate();
	} finally {
		db.close();
	}
}

// Local publication and reader tools share one cumulative ceiling, nested
// inside the existing cross-service cap. No text or reader IDs enter the ledger.
export function reserveReading(
	service:
		| "translate"
		| "dictate"
		| "saaras"
		| "embeddings"
		| "dubbing"
		| "voice"
		| "105b",
	amount: number,
	path = ".riffle/reading.sqlite",
	limit = process.env.RIFFLE_READING_LIMIT_INR,
) {
	const ceiling = localCeiling(limit ?? "0");
	if (
		!Number.isSafeInteger(ceiling) ||
		!Number.isSafeInteger(amount) ||
		amount <= 0 ||
		ceiling < amount
	)
		throw new Error("Reader service budget unavailable");
	const db = openLedger(
		path,
		`pragma busy_timeout=5000;
	create table if not exists reading_calls(
	service text not null, amount integer not null, requested_at text default current_timestamp)`,
	);
	try {
		withLocalBudget(path, amount, () =>
			db
				.transaction(() => {
					const row = db
						.query<{ spent: number }, []>(
							"select coalesce(sum(amount),0) spent from reading_calls",
						)
						.get();
					if (!row || row.spent + amount > ceiling)
						throw new Error("Reader service budget exhausted");
					db.run("insert into reading_calls(service,amount) values(?,?)", [
						service,
						amount,
					]);
				})
				.immediate(),
		);
	} finally {
		db.close();
	}
}
