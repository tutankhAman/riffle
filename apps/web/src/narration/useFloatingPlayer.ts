import {
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
	type PointerEvent,
	type KeyboardEvent,
} from "react";

type Point = { x: number; y: number };

function center(node: HTMLElement) {
	const box = node.getBoundingClientRect();
	return {
		x: box.left + box.width / 2,
		y: box.top + box.height / 2,
		width: box.width,
		height: box.height,
	};
}

export function useFloatingPlayer() {
	const [open, display] = useState(false);
	const panel = useRef<HTMLDivElement>(null);

	const trigger = useRef<HTMLButtonElement>(null);
	const origin = useRef<ReturnType<typeof center> | undefined>(undefined);
	const position = useRef<Point | undefined>(undefined);
	const pointer = useRef<(Point & { id: number }) | undefined>(undefined);
	const flight = useRef<Animation | undefined>(undefined);
	const setOpen = useCallback((value: boolean) => {
		const source = trigger.current;
		if (value && source)
			origin.current = center(source.parentElement ?? source);
		display(value);
	}, []);

	function place(node: HTMLElement, point: Point) {
		const x = Math.max(
			8,
			Math.min(
				point.x,
				document.documentElement.clientWidth - node.offsetWidth - 8,
			),
		);
		const y = Math.max(
			8,
			Math.min(point.y, window.innerHeight - node.offsetHeight - 8),
		);
		position.current = { x, y };
		node.style.left = x + "px";
		node.style.top = y + "px";
		node.style.right = "auto";
		node.style.bottom = "auto";
	}

	useLayoutEffect(() => {
		const node = panel.current;
		const anchor = trigger.current;
		if (!node || !anchor || (!open && node.hidden)) return;
		const previous = flight.current;
		const interrupted =
			previous?.playState === "running" ? getComputedStyle(node) : null;
		const from = interrupted && {
			transform: interrupted.transform,
			opacity: interrupted.opacity,
			borderRadius: interrupted.borderRadius,
		};
		previous?.cancel();
		node.hidden = false;
		if (position.current) place(node, position.current);
		const dock =
			open && origin.current
				? origin.current
				: center(anchor.parentElement ?? anchor);
		const here = center(node);
		const dx = dock.x - here.x,
			dy = dock.y - here.y;
		// Trace a shallow arc from the panel center to the compact playback button.
		const bend = Math.min(48, Math.hypot(dx, dy) * 0.08) * (dx > 0 ? 1 : -1);
		if (!open) anchor.focus({ preventScroll: true });
		const width = node.offsetWidth,
			height = node.offsetHeight;
		function frame(t: number) {
			const x = dx * t + 4 * bend * t * (1 - t);
			const sx = 1 - t + (dock.width * t) / width,
				sy = 1 - t + (dock.height * t) / height;
			return {
				transform: `translate(${x}px,${dy * t}px) scale(${sx},${sy})`,
				opacity: Math.min(1, (1 - t) * 4),
				borderRadius: `${28 + (width / 2 - 28) * t * t}px / ${28 + (height / 2 - 28) * t * t}px`,
			};
		}
		if (
			!node.animate ||
			window.matchMedia("(prefers-reduced-motion: reduce)").matches
		) {
			node.hidden = !open;
		} else {
			const frames = from
				? [from, frame(open ? 0 : 1)]
				: Array.from({ length: 17 }, (_, i) =>
						frame(open ? 1 - i / 16 : i / 16),
					);
			const animation = node.animate(frames, {
				duration: from ? 200 : open ? 420 : 340,
				easing: open
					? "cubic-bezier(.18,.82,.24,1)"
					: "cubic-bezier(.46,0,.64,1)",
			});
			flight.current = animation;
			animation.onfinish = () => {
				if (flight.current !== animation) return;
				node.hidden = !open;
				flight.current = undefined;
			};
		}
		if (!open) return;
		const clamp = () => {
			if (position.current) place(node, position.current);
		};
		const observer = new ResizeObserver(clamp);
		observer.observe(node);
		window.addEventListener("resize", clamp);
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", clamp);
			pointer.current = undefined;
		};
	}, [open]);

	const handle = {
		onPointerDown(e: PointerEvent<HTMLButtonElement>) {
			const node = panel.current;
			if (!node || !e.isPrimary || e.button !== 0) return;
			flight.current?.finish();
			const rect = node.getBoundingClientRect();
			pointer.current = {
				x: e.clientX - rect.left,
				y: e.clientY - rect.top,
				id: e.pointerId,
			};
			e.currentTarget.setPointerCapture(e.pointerId);
		},
		onPointerMove(e: PointerEvent<HTMLButtonElement>) {
			const p = pointer.current;
			if (!p || p.id !== e.pointerId || !panel.current) return;
			place(panel.current, { x: e.clientX - p.x, y: e.clientY - p.y });
		},
		onLostPointerCapture() {
			pointer.current = undefined;
		},
		onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
			const node = panel.current;
			if (!node || !e.key.startsWith("Arrow")) return;
			e.preventDefault();
			const step = e.shiftKey ? 48 : 12;
			place(node, {
				x:
					node.offsetLeft +
					(e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0),
				y:
					node.offsetTop +
					(e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0),
			});
		},
	};
	return { open, setOpen, panel, trigger, handle };
}
