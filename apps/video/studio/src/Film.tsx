import ending from "./ending.json";
import {
	AbsoluteFill,
	Img,
	Html5Audio,
	Easing,
	interpolate,
	staticFile,
	useCurrentFrame,
} from "remotion";
import {
	ArrowLeft,
	ChevronRight,
	Compass,
	UserRound,
	Library as Books,
	Mic,
	ArrowRight,
	Check,
	Square,
	Heart,
	Bookmark,
	ChevronDown,
	SlidersHorizontal,
	Headphones,
	Wifi,
	Signal,
	BatteryFull,
	Pause,
} from "../../../web/node_modules/lucide-react";
import type { CSSProperties, ReactNode } from "react";
import items from "./classics.json";
import { cardTheme } from "../../../web/src/feed/cardTheme";
import { Fonts } from "./Composition";
import cues from "../../cues.json";
import "./film.css";
const s = cues.shots,
	h = cues.hits;
const ease = Easing.bezier(0.16, 1, 0.3, 1),
	move = Easing.bezier(0.65, 0, 0.35, 1);
const step = (f: number, a: number, d = 28, curve = ease) =>
	interpolate(f, [a, a + d], [0, 1], {
		easing: curve,
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});
const book = items[2]!;
type Work = typeof book;
function Layer({
	children,
	x = 0,
	y = 0,
	o = 1,
	k = 1,
	style = {},
}: {
	children: ReactNode;
	x?: number;
	y?: number;
	o?: number;
	k?: number;
	style?: CSSProperties;
}) {
	return o <= 0 ? null : (
		<div
			className="layer"
			style={{
				transform:
					"translate(-50%,-50%) translate(" +
					x +
					"px," +
					y +
					"px) scale(" +
					k +
					")",
				opacity: o,
				...style,
			}}
		>
			{children}
		</div>
	);
}
function Intro() {
	const f = useCurrentFrame(),
		part = step(f, 97, 33, move);
	return (
		<Layer o={1 - step(f, 103, 20, move)}>
			<div className="headline">
				{["Five spare minutes.", "No book in mind."].map((line, i) => (
					<div
						key={line}
						className={i ? "accent" : ""}
						style={{
							transform: "translateY(" + (i ? 1 : -1) * 270 * part + "px)",
						}}
					>
						{line.split(" ").map((word, j) => {
							const p = step(f, i * 21 + j * 4, 24);
							return (
								<span
									key={word}
									style={{
										display: "inline-block",
										opacity: p,
										transform: "translateY(" + (1 - p) * 43 + "px)",
									}}
								>
									{j ? "\u00a0" : ""}
									{word}
								</span>
							);
						})}
					</div>
				))}
			</div>
		</Layer>
	);
}
const travel = (f: number, a: number, d = 32) => step(f, a, d, move);
function Copy({
	a,
	b,
	first,
	second,
	x = 0,
	y = 0,
	size = 106,
}: {
	a: number;
	b: number;
	first: string;
	second: string;
	x?: number;
	y?: number;
	size?: number;
}) {
	const f = useCurrentFrame(),
		out = travel(f, b, 20);
	if (f < a || out === 1) return null;
	return (
		<Layer x={x} y={y - 52 * out} o={1 - out}>
			<div
				className="headline"
				style={{ fontSize: size, textAlign: x < 0 ? "left" : "center" }}
			>
				{[first, second].map((v, i) => {
					const p = step(f, a + i * 4, 22);
					return (
						<div
							key={v}
							className={i ? "accent" : ""}
							style={{
								opacity: p,
								transform: "translateY(" + 45 * (1 - p) + "px)",
							}}
						>
							{v}
						</div>
					);
				})}
			</div>
		</Layer>
	);
}
function Touch({
	at,
	x,
	y,
	dx = 0,
	dy = 0,
}: {
	at: number;
	x: number;
	y: number;
	dx?: number;
	dy?: number;
}) {
	const f = useCurrentFrame(),
		p = travel(f, at - 4, 21);
	if (f < at - 11 || f > at + 23) return null;
	return (
		<div
			className="touch"
			style={{
				position: "absolute",
				zIndex: 8,
				left: x + p * dx,
				top: y + p * dy,
				opacity: step(f, at - 10, 9) * (1 - travel(f, at + 9, 13)),
				transform:
					"translate(-50%,-50%) scale(" +
					(0.72 - 0.22 * Math.sin(p * Math.PI)) +
					")",
			}}
		/>
	);
}
const swipes = [
	s.browse + 35,
	s.browse + 75,
	s.browse + 115,
	s.browse + 155,
	s.recall,
];
function BookRow({ item }: { item: Work }) {
	return (
		<div className="titleStrip row">
			<Img src={staticFile(item.book + ".jpg")} />
			<div>
				<strong>{item.title}</strong>
				<div>{item.author}</div>
			</div>
			<ChevronRight />
		</div>
	);
}
function Reel({ item }: { item: Work }) {
	const f = useCurrentFrame(),
		play = item === book && f >= h.listen && f < s.browse - 14,
		seconds = Math.min(cues.voiceFrames / 60, Math.max(0, (f - h.listen) / 60));
	const active = play && seconds < cues.voiceFrames / 60;
	return (
		<div className="reel" style={cardTheme(item.book)}>
			<Img className="painting" src={staticFile(item.book + ".webp")} />
			<div className="reelShade" />
			<div className="hookPlay">
				<div className="row">
					{active ? <Pause /> : <Headphones />}
					{active ? "Pause" : "Listen"}
					<span>English</span>
					<ChevronDown />
				</div>
				{play && (
					<div className="row timeline">
						<div className="rail">
							<div
								style={{
									width: (seconds / (cues.voiceFrames / 60)) * 100 + "%",
								}}
							/>
						</div>
						{Math.floor(seconds)}s <span>1×</span>
					</div>
				)}
			</div>
			<div className="reelBody">
				<p>{item.setup}</p>
				<strong className="hookQuestion">{item.hook}</strong>
				<BookRow item={item} />
				<div className="row invitation">
					<b>
						{item.action} <ArrowRight />
					</b>
					<i>
						<Heart />
					</i>
					<i>
						<Bookmark />
					</i>
				</div>
			</div>
		</div>
	);
}
function Quiz() {
	const f = useCurrentFrame(),
		listening = f >= s.recall + 71 && f < h.type,
		answered = f >= h.type,
		submitted = f >= s.recall + 178;
	const p = step(f, s.recall + 178, 22);
	return (
		<div className="quiz" style={cardTheme(book.book)}>
			<BookRow item={book} />
			{!submitted && <small>Recall</small>}
			<h2 style={{ fontSize: 26 - 5 * p }}>{book.prompt}</h2>
			{submitted ? (
				<div
					style={{
						opacity: p,
						transform: "translateY(" + 14 * (1 - p) + "px)",
					}}
				>
					<div className="row quizSuccess">
						<span>
							<Check />
						</span>
						You recalled the idea
					</div>
					<b>{book.answer}</b>
					<p>{book.reveal}</p>
					<div className="assessment">Assessed</div>
					<b className="row quizCTA">
						Revisit passage <ArrowRight />
					</b>
				</div>
			) : (
				<>
					<div className="recField">
						<span style={{ color: answered ? "#192f2a" : "#6b7571" }}>
							{answered ? book.answer : "In your own words…"}
						</span>
						<div className="row micButtons">
							{listening ? (
								<>
									<b>Cancel</b>
									<b>
										<Square fill="currentColor" /> Stop
									</b>
								</>
							) : (
								<b>
									<Mic /> Dictate
								</b>
							)}
						</div>
					</div>
					{listening && (
						<div className="recNotice">
							Listening… Review your words before submitting.
						</div>
					)}
					<div className="recNotice">
						Sarvam transcribes your voice. Review the text before submitting.
					</div>
					<div className="row submitLine">
						<span>Skip</span>
						<b
							className="row quizCTA"
							style={
								answered ? {} : { background: "#e6eae5", color: "#53615a" }
							}
						>
							{f >= s.recall + 167 ? "Checking…" : "Submit"} <ArrowRight />
						</b>
					</div>
					<Touch at={s.recall + 70} x={294} y={369} />
					<Touch at={h.type - 2} x={295} y={369} />
					<Touch at={s.recall + 167} x={234} y={548} />
				</>
			)}
		</div>
	);
}
function Stream({ later }: { later: boolean }) {
	const f = useCurrentFrame(),
		ticks = later ? swipes : [163, h.swipe],
		i = ticks.reduce((n, t) => n + travel(f, t, 26), 0);
	const feed = later
		? [items[3], items[4], items[5], items[6], items[0], null]
		: items.slice(0, 4);
	const drag = later
		? 0
		: travel(f, s.answer - 12, 20) - travel(f, s.answer + 8, 27);
	return (
		<>
			<div className="mobileTop">
				<Img src={staticFile("riffle.svg")} />
				Riffle
				<SlidersHorizontal style={{ marginLeft: "auto" }} />
			</div>
			<div className="stream">
				{feed.map((item, j) => {
					const dy = j - i;
					if (Math.abs(dy) > 1.2) return null;
					return (
						<div
							className="mobileCard"
							key={j}
							style={{
								transform: "translate(" + drag * 56 + "px," + dy * 590 + "px)",
							}}
						>
							{item ? <Reel item={item} /> : <Quiz />}
						</div>
					);
				})}
			</div>
			<div className="mobileNav">
				<b>
					<Compass />
					Discover
				</b>
				<div>
					<Books />
					Library
				</div>
				<div>
					<UserRound />
					Profile
				</div>
			</div>
			{ticks.map((at) => (
				<Touch key={at} at={at} x={292} y={580} dy={-260} />
			))}
			{!later && (
				<>
					<Touch at={h.listen} x={66} y={153} />
					<Touch at={s.answer - 10} x={82} y={466} dx={212} />
				</>
			)}
		</>
	);
}
function Phone({ later = false }: { later?: boolean }) {
	const f = useCurrentFrame();
	const arrive = later ? travel(f, s.browse - 17, 40) : travel(f, 102, 43),
		leave = later ? travel(f, s.library - 9, 37) : travel(f, s.page - 25, 43);
	const detail = travel(f, 267, 39),
		quiz = travel(f, s.recall, 31);
	if (!arrive || leave === 1) return null;
	const zoom = later
		? 1.12 +
			0.05 * quiz +
			0.5 * (travel(f, s.recall + 38, 34) - travel(f, s.library - 31, 32))
		: 1.12 + 0.055 * travel(f, 241, 48);
	return (
		<Layer
			x={later ? 446 * quiz + 894 * leave : -535 * detail - 778 * leave}
			y={(1 - arrive) * 1150 + (later ? 22 * quiz : 0)}
			k={zoom}
			style={{ zIndex: 4 }}
		>
			<div className="device-iphone-14-pro">
				<div className="device-btns" />
				<div className="device-power" />
				<div className="device-frame">
					<div className="device-screen">
						<div className="status">
							<b>9:41</b>
							<Signal />
							<Wifi />
							<BatteryFull />
						</div>
						<div className="phoneSheet">
							<Stream later={later} />
						</div>
						<div className="island" />
						<div className="homebar" />
					</div>
				</div>
			</div>
		</Layer>
	);
}
function Detail() {
	const f = useCurrentFrame(),
		enter = travel(f, s.answer - 10, 36),
		open = travel(f, s.page - 7, 38),
		exit = travel(f, s.browse - 27, 44);
	if (!enter || exit === 1) return null;
	const scroll = travel(f, s.answer + 112, 49);
	const source = step(f, s.page + 10, 25);
	return (
		<Layer
			x={-412 + 725 * enter - 313 * open}
			y={36 - 1040 * exit}
			o={enter}
			k={0.75 + 0.25 * enter + 0.054 * travel(f, s.page + 46, 76)}
		>
			<div className="detailWrap" style={{ width: 940 + 456 * open }}>
				<h1 style={{ opacity: 1 - travel(f, s.page - 27, 20) }}>
					The payoff <span className="accent">first.</span>
				</h1>
				<h1 style={{ opacity: source }}>
					Then the actual <span className="accent">page.</span>
				</h1>
				<div className="paper detailPage">
					{open < 1 && (
						<div
							className="detailFlow"
							style={{
								opacity: 1 - travel(f, s.page - 3, 16),
								width: 940,
								transform: "translateY(" + -416 * scroll + "px)",
							}}
						>
							<div className="row">
								<small>{book.topic}</small>
								<ArrowLeft /> Back
							</div>
							<h2>{book.hook}</h2>
							<p>{book.reveal}</p>
							<div className="origin">
								<small>English original · {book.chapter}</small>
								<h3>{book.title}</h3>
							</div>
							<p>{book.text}</p>
							<div className="row actions">
								<b className="cta">Read the passage</b>Stay with this book
							</div>
						</div>
					)}
					<div
						className="original"
						style={{
							opacity: source,
							transform: "translateY(" + 42 * (1 - source) + "px)",
						}}
					>
						<div className="row controls">
							<strong>{book.chapter}</strong>
							<span>EN · ¶ 1</span>
							<span>Next chapter</span>
							<b>Aa</b>
							<b>Options</b>
						</div>
						<div className="sourceBody">
							<small>English original · {book.author}</small>
							<h2>{book.title}</h2>
							<div className="notice">
								Narration unavailable for the original passage
							</div>
							<h3>{book.chapter}</h3>
							<p>
								<span
									style={{
										backgroundSize: step(f, s.page + 59, 41) * 100 + "% 100%",
									}}
								>
									{book.text}
								</span>
							</p>
						</div>
					</div>
					<Touch at={h.tap} x={214} y={643} />
				</div>
			</div>
		</Layer>
	);
}
function Playback() {
	const f = useCurrentFrame();
	if (f < s.languages || f >= s.answer) return null;
	const parts = [
		book.setup.split(". ")[0] + ".",
		book.setup.split(". ")[1]!,
		book.hook,
	];
	const starts = [h.listen, s.secondSentence, s.question, s.answer - 24];
	return (
		<>
			{parts.map((line, i) => {
				const a = starts[i]!,
					b = starts[i + 1]!;
				const p = step(f, a - 4, 23),
					out = travel(f, b - 19, 18);
				if (!p || out === 1) return null;
				const words = line.split(" ");
				return (
					<Layer
						key={line}
						x={316}
						y={-10 + 45 * (1 - p) - 38 * out}
						o={p * (1 - out)}
					>
						<div
							style={{
								width: 900,
								fontSize: i === 2 ? 88 : 78,
								lineHeight: 1.09,
								fontWeight: 550,
								letterSpacing: "-.052em",
							}}
						>
							{words.map((w, j) => (
								<span
									key={j}
									style={{
										opacity:
											0.46 +
											0.54 *
												step(f, a + ((b - a - 38) * j) / words.length - 8, 12),
										color: i === 2 ? "var(--rust)" : undefined,
									}}
								>
									{w}{" "}
								</span>
							))}
						</div>
					</Layer>
				);
			})}
			<Layer
				x={316}
				y={-295}
				o={step(f, s.languages) * (1 - travel(f, s.answer - 42, 19))}
			>
				<div
					className="row"
					style={{
						width: 900,
						color: "var(--rust)",
						fontSize: 32,
						fontWeight: 620,
					}}
				>
					<Headphones />
					Multilingual audio{" "}
					<span style={{ color: "var(--muted)", fontWeight: 450 }}>
						· English preview
					</span>
				</div>
			</Layer>
		</>
	);
}
const extra = (book: string, title: string, author: string) => ({
	book,
	title,
	author,
});
const library = [
	book,
	extra("peter-and-wendy", "Peter and Wendy", "J. M. Barrie"),
	items[4]!,
	extra("dracula", "Dracula", "Bram Stoker"),
	items[3]!,
	extra("anne-of-green-gables", "Anne of Green Gables", "L. M. Montgomery"),
	extra("the-jungle-book", "The Jungle Book", "Rudyard Kipling"),
	items[0]!,
	extra(
		"the-wonderful-wizard-of-oz",
		"The Wonderful Wizard of Oz",
		"L. Frank Baum",
	),
	extra("a-christmas-carol", "A Christmas Carol", "Charles Dickens"),
	items[5]!,
	extra("huck", "Adventures of Huckleberry Finn", "Mark Twain"),
	items[6]!,
	extra("little-women", "Little Women", "Louisa May Alcott"),
	extra(
		"alices-adventures-in-wonderland",
		"Alice’s Adventures in Wonderland",
		"Lewis Carroll",
	),
	items[1]!,
];
const samples = [
	34, 72, 43, 82, 56, 17, 89, 48, 39, 74, 65, 25, 49, 87, 54, 98,
];
function Shelf() {
	const f = useCurrentFrame(),
		enter = travel(f, s.library, 34),
		out = travel(f, s.icon - 24, 24);
	if (!enter || out === 1) return null;
	const scroll = step(
		f,
		s.shelf + 20,
		s.landing - s.shelf - 20,
		Easing.bezier(0.37, 0, 0.64, 1),
	);
	const isolate = travel(f, s.landing - 18, 40);
	const read = travel(f, s.passage - 15, 34),
		done = travel(f, s.complete - 15, 25);
	const y =
		725 -
		562 * enter -
		163 * travel(f, s.shelf + 18, 40) +
		174 * isolate -
		425 * read +
		390 * done;
	const progress =
		98 + travel(f, s.landing + 37, 43) + travel(f, s.complete - 25, 25);
	return (
		<>
			<Copy
				a={s.library + 19}
				b={s.shelf}
				first="Start with a card."
				second="Get into a book."
				size={114}
				y={-181}
			/>
			<Layer
				style={{ zIndex: 2 }}
				o={(1 - out) * enter}
				k={0.88 + 0.12 * enter - 0.09 * Math.sin(Math.PI * scroll) - 0.14 * out}
				y={y - 88 * out}
			>
				<div className="stack">
					{library.map((item, j) => {
						const last = j === library.length - 1;
						const pct = last ? progress : samples[j]!;
						const offset = (j - scroll * (library.length - 1)) * 288;
						if (Math.abs(offset) > 1100) return null;
						return (
							<div
								className="paper row shelfRow"
								key={item.book}
								style={{
									position: "absolute",
									top: 0,
									opacity:
										(last ? 1 : 1 - isolate) *
										(j ? step(f, s.shelf + 12, 25) : 1),
									transform:
										"translateY(" +
										(offset - (last ? 0 : 325 * isolate)) +
										"px)",
								}}
							>
								<Img src={staticFile(item.book + ".jpg")} />
								<div>
									<small>Library preview · Sample progress</small>
									<h2 style={{ fontSize: item.title.length > 28 ? 40 : 48 }}>
										{item.title}
									</h2>
									{item.author}
								</div>
								<div
									style={{
										width: 182,
										textAlign: "right",
										fontSize: 48,
										fontWeight: 600,
										fontVariantNumeric: "tabular-nums",
										letterSpacing: "-.05em",
										color: last && pct === 100 ? "var(--green)" : "var(--rust)",
									}}
								>
									{last && pct === 100 && (
										<Check style={{ verticalAlign: "middle", width: 40 }} />
									)}{" "}
									{Math.floor(pct)}%
									<div
										style={{
											background: "#ebe8dd",
											marginTop: 13,
											borderRadius: 9,
											overflow: "hidden",
										}}
									>
										<div
											style={{
												height: 11,
												background: "currentColor",
												width: pct + "%",
											}}
										/>
									</div>
								</div>
							</div>
						);
					})}
				</div>
			</Layer>
			{["One scroll.", "One more.", "One last line.", "Book finished."].map(
				(line, i) => {
					const start = [
						s.landing,
						s.landing + 51,
						s.passage + 6,
						s.complete + 2,
					][i]!;
					const end = [
						s.landing + 51,
						s.passage - 4,
						s.complete - 10,
						s.icon - 10,
					][i]!;
					const a = step(f, start, 19),
						b = travel(f, end - 14, 14);
					return (
						<Layer
							key={line}
							y={(i === 2 ? 12 : -161) + 59 * (1 - a) - 59 * b}
							o={a * (1 - b)}
						>
							<div
								className="headline"
								style={{
									fontSize: i === 2 ? 87 : 126,
									color: i % 2 ? "var(--rust)" : "var(--ink)",
								}}
							>
								{line}
							</div>
						</Layer>
					);
				},
			)}
			<Layer
				y={220 + 45 * (1 - read) - 70 * done}
				o={step(f, s.passage, 19) * (1 - travel(f, s.complete - 23, 16))}
			>
				<div
					style={{
						width: 1260,
						fontFamily: "newsreader",
						fontSize: 70,
						letterSpacing: "-.023em",
						lineHeight: 1.13,
						textAlign: "center",
						textWrap: "balance",
					}}
				>
					{ending.split(" ").map((w, j) => (
						<span
							key={j}
							style={{
								opacity: 0.44 + 0.56 * step(f, s.passage + 12 + j * 8, 17),
							}}
						>
							{w}{" "}
						</span>
					))}
				</div>
			</Layer>
		</>
	);
}
function End() {
	const f = useCurrentFrame(),
		inMark = step(f, s.icon, 19),
		p = travel(f, s.icon + 23, 32);
	if (f < s.icon) return null;
	return (
		<>
			<Layer x={-213 * p} y={-97 * p} o={inMark} k={0.6 + 0.4 * inMark}>
				<Img
					src={staticFile("riffle.svg")}
					style={{ display: "block", width: 167 }}
				/>
			</Layer>
			<div
				className="wordClip"
				style={{ left: 960 - 213 * p + 112, top: 540 - 97 * p, width: 450 * p }}
			>
				<div style={{ transform: "translateX(" + -440 * (1 - p) + "px)" }}>
					Riffle
				</div>
			</div>
			<Layer
				y={93 + 25 * (1 - step(f, s.brand + 12, 19))}
				o={step(f, s.brand + 12, 19)}
			>
				<div className="url">riffle.aamn.dev</div>
			</Layer>
			<Layer
				y={240 + 19 * (1 - step(f, s.brand + 18, 24))}
				o={step(f, s.brand + 18, 24)}
			>
				<div className="signature row">
					Built with <Img src={staticFile("sarvam.svg")} />
				</div>
			</Layer>
		</>
	);
}
// The supplied 1600 × 600 banner is the texture. Clip each cover independently.
const cuts: [number, number, string][] = [
	[0, 0, "0 0,110 0,112 58,96 223,0 239"],
	[1, 0, "117 9,281 26,299 247,285 279,94 261"],
	[2, 0, "284 18,451 4,472 243,303 258"],
	[0, 1, "0 266,146 280,142 322,103 331,120 540,0 528"],
	[1, 1, "105 331,290 309,303 393,289 525,319 532,321 549,132 571"],
	[2, 1, "311 289,468 303,448 538,290 524"],
	[3, 0, "1149 0,1321 12,1302 28,1308 165,1300 258,1129 244"],
	[4, 0, "1304 29,1460 13,1434 214,1489 224,1494 261,1327 279"],
	[5, 0, "1468 0,1600 0,1600 240,1435 213"],
	[3, 1, "1143 303,1287 290,1296 378,1272 541,1164 539"],
	[4, 1, "1302 309,1440 326,1471 545,1475 565,1274 541"],
	[5, 1, "1441 292,1600 274,1600 533,1473 548"],
];
function BooksEnd() {
	const f = useCurrentFrame();
	if (f < s.icon + 20) return null;
	return (
		<div className="coverStage">
			{cuts.map(([col, row, points], i) => {
				const side = col < 3 ? -1 : 1;
				const p = step(
					f,
					s.icon + 21 + (i % 3) * 5 + row * 6 + (side > 0 ? 3 : 0),
					46,
				);
				if (!p) return null;
				const shape =
					"polygon(" +
					points
						.split(",")
						.map((v) => v.split(" ").join("px ") + "px")
						.join(",") +
					")";
				return (
					<div
						key={points}
						style={{
							position: "absolute",
							transform:
								"translate(" +
								side * 515 * (1 - p) +
								"px," +
								(row ? 1 : -1) * ((row ? 122 : 149) + 125 * (1 - p)) +
								"px)",
							filter: "drop-shadow(0 9px 12px #2318052c)",
						}}
					>
						<Img
							src={staticFile("banner.png")}
							style={{
								display: "block",
								width: 1600,
								height: 600,
								clipPath: shape,
							}}
						/>
					</div>
				);
			})}
		</div>
	);
}
export function Film() {
	return (
		<AbsoluteFill className="stage film">
			<Fonts />
			<Intro />
			<Phone />
			<Playback />
			<Detail />
			<Phone later />
			<Copy
				a={s.recall + 12}
				b={s.library - 6}
				first="Answer aloud."
				second="See what stuck."
				x={-438}
				size={96}
			/>
			<Shelf />
			<BooksEnd />
			<End />
			<Html5Audio src={staticFile("pocket-mix.wav")} />
		</AbsoluteFill>
	);
}
