import {
	AbsoluteFill,
	Img,
	Sequence,
	Track,
	staticFile,
	useCurrentFrame,
	delayRender,
	continueRender,
	cancelRender,
} from "remotion";
import { useState, useEffect } from "react";
import type { ReactNode } from "react";
import {
	ArrowRight,
	Heart,
	ChevronRight,
	Bookmark,
	Headphones,
	Pause,
	Clock3,
	ChevronDown,
} from "../../../web/node_modules/lucide-react";
import { allStories } from "../../../../packages/core/src/fixtures/catalog";
import cues from "../../cues.json";
import "./style.css";

const bell = allStories.find((s) => s.id === "bell")!;
const capone = allStories.find((s) => s.id === "capone")!;
const art = (name: string) => staticFile(name + ".svg");
export function Fonts() {
	const [handle] = useState(() => delayRender("Load local fonts"));
	useEffect(() => {
		Promise.all(
			[
				["dm-sans", "normal"],
				["newsreader", "normal"],
			].map(async ([family, style]) => {
				const font = new FontFace(
					family!,
					"url(" + staticFile(family + "-" + style + ".woff2") + ")",
					{ weight: "100 900", style: style! },
				);
				document.fonts.add(await font.load());
			}),
		)
			.then(() => continueRender(handle))
			.catch(cancelRender);
	}, [handle]);
	return null;
}
function Intro() {
	return (
		<div className="headline">
			<div>Five spare minutes.</div>
			<span className="accent">No book in mind.</span>
		</div>
	);
}
export function Listen({
	active = false,
	elapsed,
}: {
	active?: boolean;
	elapsed?: number;
}) {
	const frame = useCurrentFrame();
	const time =
		elapsed ??
		(active
			? Math.max(0, (frame + cues.shots.languages - cues.hits.listen) / 60)
			: 0);
	return (
		<div className="player row">
			<strong className="row">
				{active ? <Pause /> : <Headphones />}
				{active ? "Pause" : "Listen"}
			</strong>
			<span className="row">
				English <ChevronDown />
			</span>
			<div className="rail">
				<div style={{ width: (time / 33.108) * 100 + "%" }} />
			</div>
			<span>{Math.floor(time)}s</span>
			<span className="row">
				1× <ChevronDown />
			</span>
		</div>
	);
}
export function Discover({
	story = capone,
}: {
	story?: (typeof allStories)[number];
}) {
	return (
		<div className="paper card">
			<div className="art">
				<Img src={staticFile(story.cover.slice(1))} />
				<div className="listen row">
					<Headphones />
					Listen <b>EN</b>
				</div>
			</div>
			<div className="copy">
				<div className="row">
					<small>
						{story.format} · {story.credit}
					</small>
					<i>
						<Heart />
					</i>
					<i>
						<Bookmark />
					</i>
				</div>
				<div className="hook">
					{story.id === "bell" ? <q>{story.hook}</q> : story.hook}
					<span className="accent">{story.question}</span>
				</div>
				<div className="row">
					<b className="cta">
						{story.action}
						<ArrowRight />
					</b>
					<span className="row duration">
						<Clock3 />
						&lt; 1 min
					</span>
				</div>
				<div className="row book">
					<Img src={staticFile(story.cover.slice(1))} />
					<div>
						<b>{story.title}</b>
						<div>{story.author}</div>
					</div>
					<ChevronRight />
				</div>
			</div>
		</div>
	);
}
function Split({
	first,
	second,
	children,
}: {
	first: string;
	second: string;
	children: ReactNode;
}) {
	return (
		<div className="split">
			<section>
				{first}
				<span className="accent">{second}</span>
			</section>
			{children}
		</div>
	);
}
export function Reveal() {
	return (
		<Split first="The payoff" second="first.">
			<article className="paper">
				<small>Law 12 · Retelling only</small>
				<h2>{capone.title}</h2>
				<Listen />
				<h3>{capone.passage.en[0]}</h3>
				<p>{capone.passage.en[1]}</p>
				<footer>Editorial retelling. Source text unavailable.</footer>
			</article>
		</Split>
	);
}
export function Passage() {
	return (
		<div className="reader">
			<h1>
				Then the actual <span className="accent">page.</span>
			</h1>
			<article className="paper">
				<div className="row controls">
					<strong>Chapter 1 · The bell</strong>
					<span>¶ 2</span>
					<span>Next chapter</span>
					<b>Aa</b>
					<b>Options</b>
				</div>
				<div className="page">
					<h2>{bell.title}</h2>
					<p>{bell.passage.en[0]}</p>
					<p>
						<mark>{bell.hook}</mark>
					</p>
					<p>{bell.passage.en[2]}</p>
				</div>
			</article>
		</div>
	);
}
export function Languages({ elapsed }: { elapsed?: number | undefined }) {
	const frame = useCurrentFrame();
	return (
		<div className="languages">
			<div className="headline">
				Read and listen<span className="accent">in multiple languages.</span>
			</div>
			<div className="paper">
				<h2>{bell.title}</h2>
				<Listen
					active={elapsed === undefined || elapsed >= 0}
					elapsed={Math.max(0, elapsed ?? frame / 60)}
				/>
			</div>
		</div>
	);
}
export function Recall({
	answer,
	progress = 1,
}: {
	answer?: string;
	progress?: number;
}) {
	return (
		<Split first="Later, it asks" second="what stuck.">
			<article className="paper recall">
				<small>Delayed recall · {bell.title}</small>
				<h2>When did the rule tell Mira to put out the light?</h2>
				{answer !== undefined ? (
					<div className="response">
						<div>Your answer</div>
						<div className="entry">
							{answer}
							<span className="caret" />
						</div>
					</div>
				) : (
					<div
						className="feedback"
						style={{
							clipPath: "inset(0 " + (1 - progress) * 100 + "% 0 0 round 22px)",
						}}
					>
						<strong>You recalled both details</strong>
						<p>The bell was the signal. It had to sound twice.</p>
						<footer>Simulated feedback · Assessed</footer>
					</div>
				)}
				{answer !== undefined ? (
					<div className="row">
						<b className="cta">Submit</b>
						<span>Skip</span>
					</div>
				) : (
					<b className="cta">Revisit passage</b>
				)}
			</article>
		</Split>
	);
}
export function Library() {
	return (
		<div className="library">
			<div className="headline">
				Start with a card.<span className="accent">End up in the book.</span>
			</div>
			<div className="paper row">
				<Img src={art("bell")} />
				<div>
					<small>Library</small>
					<h2>{bell.title}</h2>
					<span>Riffle</span>
				</div>
				<b className="cta">Resume · ¶ 2</b>
			</div>
		</div>
	);
}
export function Brand() {
	return (
		<div className="brand">
			<div className="row">
				<Img src={art("riffle")} />
				Riffle
			</div>
			<div>riffle.aamn.dev</div>
			<div className="credit row">
				Built with <Img src={art("sarvam")} />
			</div>
		</div>
	);
}
const s = cues.shots;
export function Design() {
	return (
		<AbsoluteFill className="stage">
			<Fonts />
			<Track name="Style frames">
				<Sequence
					name="Opening"
					from={s.intro}
					durationInFrames={s.feed}
					className="center"
				>
					<Intro />
				</Sequence>
				<Sequence
					name="Discover"
					from={s.feed}
					durationInFrames={s.answer - s.feed}
					className="center"
				>
					<Discover />
				</Sequence>
				<Sequence
					name="Retelling"
					from={s.answer}
					durationInFrames={s.page - s.answer}
					className="center"
				>
					<Reveal />
				</Sequence>
				<Sequence
					name="Read"
					from={s.page}
					durationInFrames={s.languages - s.page}
					className="center"
				>
					<Passage />
				</Sequence>
				<Sequence
					name="Languages"
					from={s.languages}
					durationInFrames={s.recall - s.languages}
					className="center"
				>
					<Languages />
				</Sequence>
				<Sequence
					name="Recall"
					from={s.recall}
					durationInFrames={s.library - s.recall}
					className="center"
				>
					<Recall />
				</Sequence>
				<Sequence
					name="Library"
					from={s.library}
					durationInFrames={s.brand - s.library}
					className="center"
				>
					<Library />
				</Sequence>
				<Sequence
					name="End card"
					from={s.brand}
					durationInFrames={cues.frames - s.brand}
					className="center"
				>
					<Brand />
				</Sequence>
			</Track>
		</AbsoluteFill>
	);
}
