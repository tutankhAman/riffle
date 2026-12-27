import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Logo } from "./Logo";
import { useMedia } from "./useMedia";

const quotes = [
	"Curiouser and curiouser!",
	"We’re all mad here.",
	"Call me Ishmael.",
	"All the world’s a stage.",
	"To thine own self be true.",
	"The rest is silence.",
	"What’s in a name?",
	"The play’s the thing.",
	"I am no bird.",
	"Reader, I married him.",
	"I contain multitudes.",
	"I celebrate myself.",
	"Only connect.",
	"Nevermore.",
	"The game is afoot.",
	"It was the best of times.",
	"Beware the Jabberwock!",
	"A thing of beauty is a joy for ever.",
	"I have been bent and broken.",
	"Twinkle, twinkle, little bat!",
];

export function BrandQuote({ hidden }: { hidden: boolean }) {
	const pill = useRef<HTMLDivElement>(null);
	const reduced = useMedia("(prefers-reduced-motion: reduce)");
	const [current, setCurrent] = useState(0);
	useEffect(() => {
		if (hidden || reduced) return;
		const timer = window.setInterval(() => {
			if (document.hidden) return;
			const root = pill.current;
			if (!root) return;
			const lines = root.querySelectorAll<HTMLElement>(".brand-line");
			const active = lines[current];
			if (!active) return;
			const available =
				document.documentElement.clientWidth -
				24 -
				root.offsetWidth +
				active.offsetWidth;
			const choices = Array.from(lines, (line, i) =>
				i !== current && line.scrollWidth <= available ? i : -1,
			).filter((i) => i >= 0);
			const next = choices[Math.floor(Math.random() * choices.length)];
			if (next !== undefined) setCurrent(next);
		}, 6000);
		return () => window.clearInterval(timer);
	}, [hidden, reduced, current]);

	const previous = useRef(current);
	useLayoutEffect(() => {
		const root = pill.current;
		const from = previous.current;
		previous.current = current;
		if (!root || reduced || from === current) return;
		const lines = root.querySelectorAll<HTMLElement>(".brand-line");
		const oldLine = lines[from];
		const newLine = lines[current];
		const glass = root.querySelector(".brand-glass");
		const content = root.querySelector(".brand-content");
		if (!oldLine || !newLine || !glass || !content) return;
		const width = root.offsetWidth;
		const delta = newLine.offsetWidth - oldLine.offsetWidth;
		const morph = { duration: 500, easing: "cubic-bezier(.77,0,.175,1)" };
		const animations = [
			glass.animate(
				[
					{ transform: `scaleX(${(width - delta) / width})` },
					{ transform: "none" },
				],
				morph,
			),
			content.animate(
				[{ transform: `translateX(${delta / 2}px)` }, { transform: "none" }],
				morph,
			),
			oldLine.animate(
				[{ visibility: "visible" }, { visibility: "visible" }],
				300,
			),
		];
		for (const line of [oldLine, newLine]) {
			const incoming = line === newLine;
			const words = Array.from(line.children);
			words.forEach((word, index) => {
				const delay = (100 * index) / Math.max(1, words.length - 1);
				const rest = { opacity: 1, transform: "none" };
				const away = {
					opacity: 0,
					transform: `translateY(${incoming ? 17 : -17}px) scale(.94)`,
				};
				animations.push(
					word.animate(incoming ? [away, rest] : [rest, away], {
						duration: incoming ? 300 : 200,
						delay: incoming ? 200 + delay : delay,
						easing: incoming ? "cubic-bezier(.23,1,.32,1)" : "ease-out",
						fill: "both",
					}),
				);
			});
		}
		return () => {
			for (const animation of animations) animation.cancel();
		};
	}, [current, reduced]);

	return (
		<div className="brand-pill" ref={pill}>
			<div className="brand-glass" />
			<div className="brand-content">
				<Logo />
				<div className="brand-quotes" aria-hidden="true">
					{quotes.map((quote, i) => (
						<span
							key={quote}
							className="brand-line"
							data-current={i === current}
						>
							{Array.from(`“${quote}”`.matchAll(/\S+ */g), (word) => (
								<span key={word.index}>{word[0]}</span>
							))}
						</span>
					))}
				</div>
			</div>
		</div>
	);
}
