import { covers } from "./covers";

// A long shared swell travels across the page. Shorter waves vary with
// position and depth. Whole periods keep both position and velocity
// continuous at the seam. Percentages scale the drift with the covers.
function drift(index: number) {
	const [, left, top] = covers[index]!;
	const offset = left * 0.065 + top * 0.044;
	// Nearby covers share the slow current but rock out of phase.
	const phase = index * Math.PI * (3 - Math.sqrt(5));
	const depth = index < 5 ? 0.74 : 1;
	const samples = 144;
	return Array.from({ length: samples + 1 }, (_, frame) => {
		const t = (frame * 2 * Math.PI) / samples;
		const swell = 3 * t - offset;
		const x = depth * (9 * Math.cos(swell) + 4 * Math.sin(5 * t + phase));
		const y = depth * (7 * Math.sin(swell) + 2.8 * Math.sin(7 * t - phase));
		const roll =
			depth * (1.8 * Math.sin(4 * t + phase) + 1.1 * Math.cos(swell));
		const pitch = depth * 1.8 * Math.cos(5 * t + phase);
		return {
			transform: `translate3d(${x}%,${y}%,0) perspective(800px) rotateX(${pitch}deg) rotate(${roll}deg)`,
		};
	});
}

type Point = { x: number; y: number };

function floatingBook(img: HTMLImageElement, index: number) {
	const anchor = img.parentElement!;
	const animation = anchor.animate(drift(index), {
		duration: 54000,
		iterations: Infinity,
	});
	let x = 0,
		y = 0,
		vx = 0,
		vy = 0,
		roll = 0,
		spin = 0;
	let dx = 0,
		dy = 0,
		width = 0;
	let displaced = false;

	return {
		animation,
		// Read the drifting parent, independent of the spring on the image.
		sample(point: Point) {
			const rect = anchor.getBoundingClientRect();
			width = rect.width;
			dx = rect.left + width / 2 - point.x;
			dy = rect.top + rect.height / 2 - point.y;
		},
		advance(dt: number, near: boolean, flow: Point) {
			const active =
				near && width > 0 && dx * dx + dy * dy < (width * 2.8) ** 2;
			if (!active && !displaced) return false;
			// Water pressure falls away as the displaced book clears the pointer.
			// A passing stroke carries some water with it, turning off-center hits.
			// A direct hit still needs a direction, even if the pointer lands
			// exactly at the center. Bias it slightly to one side.
			const rx = dx + x + (index % 2 ? 1 : -1) * width * 0.025,
				ry = dy + y;
			const distance2 = rx * rx + ry * ry;
			const pressure = active
				? Math.exp(-distance2 / (1.65 * width * width))
				: 0;
			const length = Math.sqrt(distance2 + (0.2 * width) ** 2) || 1;
			const nx = rx / length,
				ny = ry / length;
			const push = pressure * width;
			const tx = push * (0.74 * nx + 0.36 * flow.x);
			const ty = push * (0.82 * ny + 0.36 * flow.y);
			const turn = pressure * (7 * nx + 11 * (ny * flow.x - nx * flow.y));
			// Smaller forces in the wake take longer to arrive. Carry velocity
			// through turns instead of starting a new animation on each hit.
			const speed = 5 + 5 * pressure;
			const steps = Math.ceil(dt * 120);
			const h = dt / steps;
			for (let i = 0; i < steps; i++) {
				vx += ((tx - x) * speed * speed - 1.6 * speed * vx) * h;
				vy += ((ty - y) * speed * speed - 1.6 * speed * vy) * h;
				spin += ((turn - roll) * 42 - 10 * spin) * h;
				x += vx * h;
				y += vy * h;
				roll += spin * h;
			}
			const moving =
				Math.abs(tx - x) + Math.abs(ty - y) + Math.abs(turn - roll) > 0.04 ||
				Math.abs(vx) + Math.abs(vy) + Math.abs(spin) > 0.1;
			displaced = active || moving;
			if (!displaced) {
				x = y = vx = vy = roll = spin = 0;
				img.style.transform = "";
			} else {
				const tilt = vx / 85;
				img.style.transform = `translate3d(${x}px,${y}px,0) perspective(800px) rotateY(${tilt}deg) rotate(calc(var(--angle) + ${roll}deg))`;
			}
			return moving;
		},
	};
}

export function floatBooks(surface: HTMLElement) {
	const books = Array.from(surface.querySelectorAll("img"), floatingBook);
	let paused = false,
		frame = 0,
		lastTime = 0;
	let pointer: Point | null = null,
		previous: Point | null = null;
	const flow = { x: 0, y: 0 };
	let release = 0;

	function tick(now: number) {
		frame = 0;
		const dt = lastTime
			? Math.max(0.001, Math.min((now - lastTime) / 1000, 0.05))
			: 1 / 60;
		lastTime = now;
		if (release && now >= release) {
			pointer = null;
			release = 0;
		}
		const dx = pointer && previous ? pointer.x - previous.x : 0;
		const dy = pointer && previous ? pointer.y - previous.y : 0;
		const scale = Math.hypot(dx, dy, dt * 850);
		const blend = 1 - Math.exp(-dt * 14);
		flow.x += (dx / scale - flow.x) * blend;
		flow.y += (dy / scale - flow.y) * blend;
		if (pointer && pointer !== previous)
			for (const book of books) book.sample(pointer);
		previous = pointer;
		let moving = Boolean(pointer && release);
		for (const book of books)
			if (book.advance(dt, !!pointer, flow)) moving = true;
		if (moving) frame = requestAnimationFrame(tick);
		else lastTime = 0;
	}
	function wake() {
		if (!frame && !paused) frame = requestAnimationFrame(tick);
	}
	function move(e: PointerEvent) {
		if (paused || !e.isPrimary) return;
		release = 0;
		pointer = { x: e.clientX, y: e.clientY };
		wake();
	}
	function leave(e: PointerEvent) {
		if (!e.isPrimary) return;
		// Give a quick tap time to move the water even between two frames.
		if (e.pointerType === "touch") release = performance.now() + 115;
		else pointer = null;
		wake();
	}
	function clear() {
		pointer = null;
		release = 0;
		wake();
	}
	function stop() {
		cancelAnimationFrame(frame);
		frame = lastTime = release = 0;
		pointer = previous = null;
		flow.x = flow.y = 0;
	}
	surface.addEventListener("pointermove", move);
	surface.addEventListener("pointerdown", move);
	surface.addEventListener("pointerleave", leave);
	surface.addEventListener("pointercancel", clear);
	window.addEventListener("blur", clear);
	window.addEventListener("resize", clear);
	return {
		setPaused(value: boolean) {
			paused = value;
			for (const { animation } of books)
				if (paused) animation.pause();
				else animation.play();
			if (paused) stop();
			else wake();
		},
		dispose() {
			stop();
			for (const { animation } of books) animation.cancel();
			surface.removeEventListener("pointermove", move);
			surface.removeEventListener("pointerdown", move);
			surface.removeEventListener("pointerleave", leave);
			surface.removeEventListener("pointercancel", clear);
			window.removeEventListener("blur", clear);
			window.removeEventListener("resize", clear);
		},
	};
}
