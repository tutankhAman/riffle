import { useEffect, useState } from "react";
import icon from "./riffle-icon.svg";

// Keep the same line through catalog, account and first-feed loading.
const lines = [
	{
		text: "“Till this moment, I never knew myself.”",
		by: "Jane Austen · Pride and Prejudice",
	},
	{
		text: "“It’s no use going back to yesterday, because I was a different person then.”",
		by: "Lewis Carroll · Alice’s Adventures in Wonderland",
	},
	{
		text: "“I could easily forgive his pride, if he had not mortified mine.”",
		by: "Jane Austen · Pride and Prejudice",
	},
	{ text: "“Bookkeeper” has three pairs of double letters in a row." },
	{ text: "“Listen” and “silent” are made of the same six letters." },
	{ text: "“Level” reads the same backwards." },
	{ text: "Every letter in “almost” is in alphabetical order." },
	{ text: "“The eyes” and “they see” use exactly the same letters." },
];
let current = Math.floor(Math.random() * lines.length);
export function AppLoader() {
	const [line, show] = useState(() => lines[current]!);
	useEffect(() => {
		const rotate = window.setInterval(() => {
			current =
				(current + 1 + Math.floor(Math.random() * (lines.length - 1))) %
				lines.length;
			show(lines[current]!);
		}, 6000);
		return () => window.clearInterval(rotate);
	}, []);
	return (
		<div className="app-loader" role="status" aria-label="Opening Riffle">
			<div className="opening-mark">
				<img src={icon} alt="" width="29" height="29" /> Riffle
			</div>
			<div className="opening-line" key={line.text}>
				<p>{line.text}</p>
				{line.by && <small>{line.by}</small>}
			</div>
			<span>Opening Riffle…</span>
		</div>
	);
}
