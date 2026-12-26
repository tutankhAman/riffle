import { useEffect, useState } from "react";
import { Heart, Bookmark, ArrowRight } from "lucide-react";
import type { PrivateIdea } from "@riffle/core/imports";
import {
	defaults,
	marks,
	mark,
	request,
	usePrivateShelf,
	type Item,
} from "../library/private";
import { PrivateCover } from "../library/PrivateCover";
import { useSession } from "../library/session";
import { openLink } from "../navigation";
import "./privateCard.css";

export type Slot = {
	id: string;
	owner: string;
	item: Item;
	idea: PrivateIdea;
	number: number;
};
export function useCards(enabled: boolean) {
	const { owner, shelf, failed: offline } = usePrivateShelf(enabled);
	const [slots, set] = useState<Slot[]>([]);
	const [failed, fail] = useState(false);
	const [loaded, ready] = useState(false);
	useEffect(() => {
		if (!shelf || !owner) return;
		const controller = new AbortController();
		async function load(item: Item) {
			if (!item.cardInfo?.count) return [];
			const ideas: PrivateIdea[] = await (
				await request(owner, item.id + "/ideas", { signal: controller.signal })
			).json();
			return ideas.map((idea, number) => ({
				owner,
				item,
				number,
				id: item.id + ":" + number,
				idea,
			}));
		}
		Promise.all(shelf.items.map(load))
			.then((rows) => {
				if (controller.signal.aborted) return;
				set(rows.flat().sort((a, b) => a.number - b.number));
				fail(false);
				ready(true);
			})
			.catch(() => {
				if (!controller.signal.aborted) fail(true);
			});
		return () => controller.abort();
	}, [shelf, owner]);
	return {
		slots: slots.filter((s) => s.owner === owner),
		loaded,
		failed: failed || offline,
		available: shelf?.items.some((i) => i.cardInfo),
	};
}

export function SavedIdea({
	owner,
	id,
	index,
}: {
	owner: string;
	id: string;
	index: number;
}) {
	const { slots, failed, loaded } = useCards(true);
	const slot = slots.find(
		(s) => s.item.id === id && s.owner === owner && s.number === index,
	);
	return slot ? (
		<PrivateCard slot={slot} expanded />
	) : (
		<p role="status">
			{failed || loaded ? "Couldn’t load this idea." : "Opening idea…"}
		</p>
	);
}
export function PrivateCard({
	slot,
	expanded = false,
}: {
	slot: Slot;
	expanded?: boolean;
}) {
	const { owner, item, idea, number } = slot;
	const [state, set] = useState(() => marks(owner, item.id));
	const [show, reveal] = useState(expanded);
	const [recall, ask] = useState(false);
	const [answer, check] = useState(false);
	const [hi, hindi] = useState(useSession().data.taste.hindi);
	const d = item.details ?? defaults(item.title);
	function update(patch: Partial<typeof state>) {
		mark(owner, item.id, patch);
		set(marks(owner, item.id));
	}
	const lang = hi ? "hi" : "en";
	const setup = hi ? idea.setupHi : idea.setup;
	const saved = state.saved.includes(number);
	const actions = (
		<div className="card-actions">
			<button
				type="button"
				className="circle"
				aria-label="Like book"
				aria-pressed={state.liked}
				onClick={() => update({ liked: !marks(owner, item.id).liked })}
			>
				<Heart />
			</button>
			<button
				type="button"
				className="circle"
				aria-label="Save idea"
				aria-pressed={saved}
				onClick={() => {
					const current = marks(owner, item.id).saved;
					update({
						saved: current.includes(number)
							? current.filter((n) => n !== number)
							: [...current, number],
					});
				}}
			>
				<Bookmark />
			</button>
		</div>
	);
	return (
		<article
			className="card private-card"
			style={
				{
					"--cover-shade": "color-mix(in srgb," + d.color + " 27%,#080808)",
				} as React.CSSProperties
			}
		>
			<div className="art">
				<PrivateCover details={d} />
				<button
					className="switch-text"
					type="button"
					aria-label="Switch text language"
					onClick={() => hindi(!hi)}
				>
					{hi ? "English" : "हिन्दी"}
				</button>
			</div>
			<div className="copy">
				<p className="setup" lang={setup ? lang : "en"}>
					{setup ?? idea.topic}
				</p>
				<h1 className="question" lang={lang}>
					{hi ? idea.hookHi : idea.hook}
				</h1>
				<div className="private-credit">
					<strong>{item.title}</strong>
					{d.author && <span>{d.author}</span>}
				</div>
				{show ? (
					<div className="private-passage">
						<p>{idea.reveal}</p>
						<blockquote>
							“{idea.quote}”
							<cite>
								{idea.chapter || item.title} · ¶ {idea.block + 1}
							</cite>
						</blockquote>
						<div className="continue">
							<a
								className="primary"
								onClick={openLink}
								href={"#/imports/" + item.id + "/source-" + number}
							>
								Read in context <ArrowRight />
							</a>
							{actions}
						</div>
						{recall ? (
							<>
								<p>{idea.prompt}</p>
								{answer ? (
									<p>{idea.answer}</p>
								) : (
									<button
										type="button"
										onClick={() => {
											check(true);
											update({
												recalled: [
													...new Set([
														...marks(owner, item.id).recalled,
														number,
													]),
												],
											});
										}}
									>
										Show answer
									</button>
								)}
							</>
						) : (
							<button type="button" onClick={() => ask(true)}>
								Test your recall
							</button>
						)}
						{!expanded && (
							<button type="button" onClick={() => reveal(false)}>
								Close passage
							</button>
						)}
					</div>
				) : (
					<div className="continue">
						<button
							type="button"
							className="primary"
							onClick={() => {
								reveal(true);
								update({
									seen: [...new Set([...marks(owner, item.id).seen, number])],
								});
							}}
						>
							Reveal idea <ArrowRight />
						</button>
						{actions}
					</div>
				)}
			</div>
		</article>
	);
}
