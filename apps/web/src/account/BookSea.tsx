import { Pause, Play } from "lucide-react";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useMedia } from "../useMedia";
import { covers } from "./covers";
import { floatBooks } from "./floatBooks";

export function BookSea() {
	const sea = useRef<HTMLDivElement>(null);
	const motion = useRef<ReturnType<typeof floatBooks> | null>(null);
	const reduced = useMedia("(prefers-reduced-motion: reduce)");
	const [override, setOverride] = useState<boolean>();
	const paused = override ?? reduced;
	const Icon = paused ? Play : Pause;

	useLayoutEffect(() => {
		if (!sea.current) return;
		const controller = floatBooks(sea.current);
		motion.current = controller;
		return () => {
			controller.dispose();
			motion.current = null;
		};
	}, []);
	useLayoutEffect(() => motion.current?.setPaused(paused), [paused]);

	return (
		<>
			<div ref={sea} className="book-sea" aria-hidden="true">
				{covers.map(([src, x, y, w, angle]) => (
					<div
						key={src}
						style={
							{
								left: x + "%",
								top: y + "%",
								"--size": w,
								"--angle": angle + "deg",
							} as CSSProperties
						}
					>
						<img src={src} alt="" decoding="async" draggable={false} />
					</div>
				))}
			</div>
			<button
				className="login-motion"
				type="button"
				aria-label={paused ? "Resume motion" : "Pause motion"}
				onClick={() => setOverride(!paused)}
			>
				<Icon aria-hidden="true" />
			</button>
		</>
	);
}
