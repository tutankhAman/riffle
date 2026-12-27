import { expect, type Page } from "@playwright/test";

export async function withReader(
	page: Page,
	baseURL: string | undefined,
	run: (owner: string, password: string) => Promise<void>,
) {
	if (!baseURL) throw Error("The catalog server is required");
	const password = crypto.randomUUID();
	const headers = { origin: new URL(baseURL).origin };
	const created = await page.request.post("/api/auth/sign-up/email", {
		headers,
		data: {
			email: crypto.randomUUID() + "@example.com",
			name: "Mira Patel",
			password,
			confirmPassword: password,
		},
	});
	expect(created.ok()).toBe(true);
	const owner = (await created.json()).user.id as string;
	try {
		await page.goto("/");
		await page.getByRole("button", { name: "Skip", exact: true }).click();
		await expect(page.locator('[data-page="discover"] main')).toBeVisible();
		await run(owner, password);
	} finally {
		const response = await page.request.post("/api/auth/delete-user", {
			headers,
			data: { password },
		});
		expect([200, 401]).toContain(response.status());
	}
}

export async function syntheticMic(page: Page) {
	await page.addInitScript(() => {
		Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
			value: async () => {
				sessionStorage.setItem("started", "yes");
				const ctx = new AudioContext();
				const destination = ctx.createMediaStreamDestination();
				const tone = ctx.createOscillator();
				tone.connect(destination);
				tone.start();
				const track = destination.stream.getAudioTracks()[0]!;
				const stop = track.stop.bind(track);
				track.stop = () => {
					stop();
					sessionStorage.setItem("released", track.readyState);
					void ctx.close();
				};
				return destination.stream;
			},
		});
	});
}
