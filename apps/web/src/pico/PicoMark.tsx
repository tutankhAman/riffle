import { type RefObject, useEffect, useState } from "react";
import reactions from "./reactions.webp";
import reading from "./reading.webp";

const poses = {
	listening: [reading, "300% 100%", "0% 0%"],
	thinking: [reading, "300% 100%", "50% 0%"],
	speaking: [reading, "300% 100%", "100% 0%"],
	sleepy: [reactions, "200% 200%", "0% 0%"],
	scholar: [reactions, "200% 200%", "100% 0%"],
	eureka: [reactions, "200% 200%", "0% 100%"],
	shhh: [reactions, "200% 200%", "100% 100%"],
} as const;
export type Pose = keyof typeof poses;

export function useReaderPose(
	article: RefObject<HTMLElement | null>,
	awake: boolean,
): Pose {
	const [idle, sleep] = useState(false);
	const [selected, select] = useState(false);
	useEffect(() => {
		let timer = 0;
		function wake() {
			sleep(false);
			window.clearTimeout(timer);
			if (!awake) timer = window.setTimeout(() => sleep(true), 60000);
		}
		function selection() {
			const range = window.getSelection();
			select(
				!!range &&
					!range.isCollapsed &&
					!!article.current?.contains(range.anchorNode),
			);
			wake();
		}
		selection();
		document.addEventListener("selectionchange", selection);
		const events = ["keydown", "pointerdown", "scroll", "visibilitychange"];
		for (const name of events) document.addEventListener(name, wake, true);
		return () => {
			window.clearTimeout(timer);
			document.removeEventListener("selectionchange", selection);
			for (const name of events) document.removeEventListener(name, wake, true);
		};
	}, [article, awake]);
	return selected ? "scholar" : idle && !awake ? "sleepy" : "listening";
}

// Keep both sprite sheets loaded so a new pose can fade in on the first frame.
export function PicoMark({ pose }: { pose: Pose }) {
	return (
		<span className="pico-mark" data-pose={pose} aria-hidden="true">
			{Object.entries(poses).map(
				([name, [src, backgroundSize, backgroundPosition]]) => (
					<span
						key={name}
						data-visible={name === pose}
						style={{
							backgroundImage: `url(${src})`,
							backgroundSize,
							backgroundPosition,
						}}
					/>
				),
			)}
		</span>
	);
}
