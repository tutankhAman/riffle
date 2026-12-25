// This entry point runs only in the no-network parser image.
import { unlinkSync, existsSync } from "node:fs";
import { parse, type Format } from "./index";
import { maxInput } from "./limits";
async function recognize(pdf: Uint8Array) {
	const raster = Bun.spawn(
		["pdftoppm", "-singlefile", "-scale-to", "2000", "-gray", "-"],
		{
			stdin: new Blob([new Uint8Array(pdf)]),
			stdout: "pipe",
			stderr: "ignore",
			timeout: 8000,
		},
	);
	const bytes = await new Response(raster.stdout).bytes();
	if ((await raster.exited) || !bytes.length || bytes.length > 5000000)
		throw Error();
	const ocr = Bun.spawn(["tesseract", "stdin", "stdout", "-l", "eng+hin"], {
		stdin: new Blob([bytes]),
		stdout: "pipe",
		stderr: "ignore",
		timeout: 10000,
	});
	const text = await new Response(ocr.stdout).text();
	if ((await ocr.exited) || !text.trim()) throw Error();
	return text;
}
async function extract(format: string, bytes: Uint8Array) {
	if (!["txt", "epub", "pdf"].includes(format)) throw Error();
	return parse(format as Format, bytes, recognize);
}
const arg = process.argv[2];
if (arg) {
	try {
		process.stdout.write(
			JSON.stringify(await extract(arg, await Bun.stdin.bytes())),
		);
	} catch {
		process.exitCode = 1;
	}
} else {
	const unix = "/ipc/parser.sock";
	if (existsSync(unix)) unlinkSync(unix);
	let busy = false;
	Bun.serve({
		unix,
		maxRequestBodySize: maxInput,
		idleTimeout: 90,
		async fetch(req) {
			if (busy) return new Response(null, { status: 429 });
			busy = true;
			const expiry = setTimeout(() => process.exit(1), 60000);
			try {
				return Response.json(
					await extract(new URL(req.url).pathname.slice(1), await req.bytes()),
				);
			} catch {
				return new Response(null, { status: 422 });
			} finally {
				clearTimeout(expiry);
				busy = false;
			}
		},
	});
}
