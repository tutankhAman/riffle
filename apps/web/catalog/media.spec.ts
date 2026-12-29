import { variantPath } from "../src/feed/variants";
import { test, expect } from "@playwright/test";
import art from "../src/feed/art.json" with { type: "json" };
import speech from "../src/speech.json" with { type: "json" };
import { mediaOrigin } from "../src/mediaOrigin";

// Opt in to live Worker checks. Only the published public manifest is read.
if (process.env.RIFFLE_VERIFY_MEDIA === "true") {
	test.use({ deviceScaleFactor: 2 });
	test("R2 originals enhance a local first frame and all public media decodes", async ({
		page,
	}) => {
		test.setTimeout(180000);
		await page.addInitScript(() =>
			localStorage.setItem("riffle:mute-hooks", "true"),
		);
		const errors: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message));
		const requests: string[] = [];
		page.on("request", (r) => requests.push(r.url()));
		await page.goto("/", { waitUntil: "domcontentloaded" });
		const active = page.locator("[data-active=true] img.print");
		await expect(active).toHaveAttribute("src", /\/assets\/.+\.(webp|avif)$/);
		await expect(active).toHaveAttribute(
			"src",
			/^https:\/\/riffle-art\.tutankhaman\.workers\.dev\/art\/.+\.webp$/,
		);
		expect(requests.some((url) => url.includes("/public-audio/"))).toBe(false);
		const urls = [
			...Object.values(art).flatMap((a) => [a.covers, a.prints]),
			...Object.values(speech).flatMap((g) => Object.values(g)),
		].map((k) => mediaOrigin + "/" + k);
		const counts = await page.evaluate(async (pending) => {
			let images = 0,
				clips = 0;
			async function decode() {
				for (let url = pending.pop(); url; url = pending.pop()) {
					if (url.endsWith(".mp3")) {
						const audio = new Audio();
						audio.muted = true;
						audio.src = url;
						await audio.play();
						if (!Number.isFinite(audio.duration) || audio.duration <= 0)
							throw Error("Invalid duration " + url);
						await new Promise<void>((resolve, reject) => {
							const timer = setTimeout(
								() => reject(Error("Seek timeout " + url)),
								10000,
							);
							audio.onseeked = () => {
								clearTimeout(timer);
								resolve();
							};
							audio.onerror = () => reject(Error("Audio error " + url));
							audio.currentTime = audio.duration / 2;
						});
						audio.pause();
						audio.removeAttribute("src");
						audio.load();
						clips++;
					} else {
						const image = new Image();
						image.src = url;
						await image.decode();
						if (!image.naturalWidth) throw Error("Missing illustration " + url);
						images++;
					}
				}
			}
			await Promise.all(Array.from({ length: 4 }, decode));
			return { images, clips };
		}, urls);
		expect(counts.images).toBe(2 * Object.keys(art).length);
		expect(counts.clips).toBe(urls.length - counts.images);
		expect(errors).toEqual([]);
		console.log("Verified R2 playback and artwork", counts);
	});
}

test("all genre covers render when the public art Worker is unavailable", async ({
	page,
}) => {
	await page.route(mediaOrigin + "/**", (route) => route.abort());
	await page.goto("/");
	const skip = page.getByRole("button", { name: "Skip tour" });
	if (await skip.isVisible()) await skip.click();
	await page.addLocatorHandler(skip, () => skip.click());
	await page.getByRole("link", { name: "Profile", exact: true }).click();
	await page.getByRole("link", { name: "Edit interests" }).click();
	const images = page.locator(".genre-book img");
	await expect(images).toHaveCount(24);
	const widths = await images.evaluateAll(async (images) =>
		Promise.all(
			images.map(async (element) => {
				const img = element as HTMLImageElement;
				await img.decode();
				return img.naturalWidth;
			}),
		),
	);
	expect(widths).toEqual(Array(24).fill(160));
	const paths = Object.keys(art)
		.flatMap((id) => [variantPath(id, "covers"), variantPath(id, "prints")])
		.filter((path): path is string => !!path);
	await page.evaluate(async (paths) => {
		for (const path of paths) {
			const img = new Image();
			img.src = "/" + path;
			await img.decode();
			if (img.naturalWidth !== (path.endsWith(".avif") ? 400 : 160))
				throw Error("Invalid preview " + path);
		}
	}, paths);
});
