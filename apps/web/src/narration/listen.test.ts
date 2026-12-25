import { expect, test } from "bun:test";
import { observePlayback } from "./listen";

function setup() {
	const page = Object.assign(new EventTarget(), { hidden: false });
	const player = Object.assign(new EventTarget(), { ended: false });
	let count = 0;
	const playback = observePlayback(player, page, () => count++);
	function emit(name: string) {
		player.ended = name === "ended";
		player.dispatchEvent(new Event(name));
	}
	return { page, player, emit, playback, count: () => count };
}
test("only deliberate foreground playback that starts and reaches the end counts once", () => {
	const { player, playback, emit, count } = setup();
	emit("playing");
	emit("ended");
	playback.start();
	emit("ended");
	expect(count()).toBe(0);
	playback.start();
	emit("playing");
	// HTML media can pause automatically before dispatching ended.
	player.ended = true;
	player.dispatchEvent(new Event("pause"));
	emit("ended");
	emit("ended");
	playback.start();
	emit("playing");
	emit("ended");
	expect(count()).toBe(1);
});
for (const stop of ["hidden", "error", "pause", "cancel", "dispose"]) {
	test(
		stop + " invalidates late playback, even if visible again at the end",
		() => {
			const { playback, page, emit, count } = setup();
			playback.start();
			emit("playing");
			if (stop === "hidden") {
				page.hidden = true;
				page.dispatchEvent(new Event("visibilitychange"));
				page.hidden = false;
				page.dispatchEvent(new Event("visibilitychange"));
			} else if (stop === "cancel" || stop === "dispose") playback[stop]();
			else emit(stop);
			emit("playing");
			emit("ended");
			expect(count()).toBe(0);
			playback.start();
			emit("playing");
			emit("ended");
			expect(count()).toBe(stop === "dispose" ? 0 : 1);
		},
	);
}
test("hidden intent or hidden completion never counts", () => {
	const { playback, page, emit, count } = setup();
	page.hidden = true;
	playback.start();
	page.hidden = false;
	emit("playing");
	emit("ended");
	playback.start();
	emit("playing");
	page.hidden = true;
	emit("ended");
	expect(count()).toBe(0);
});
