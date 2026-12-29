import { useEffect, useState } from "react";
import { toggle } from "@riffle/core/library";
import { account } from "../account/port";
import { useSession, update } from "../library/session";
import { Heart, Bookmark, ArrowRight } from "lucide-react";
import type { PrivateIdea } from "@riffle/core/imports";
import {
	defaults,
	privateCardId,
	marks,
	mark,
	request,
	usePrivateShelf,
	type Item,
} from "../library/private";
import { PrivateCover } from "../library/PrivateCover";
import { CardLanguage, useCardLanguage } from "./CardLanguage";
import { languageTag, type NarrationLocale } from "@riffle/core/languages";
import { Headphones, Square } from "lucide-react";
import { openLink } from "../navigation";
import "./privateCard.css";

export type Slot = {
	id: string;
	owner: string;
	item: Item;
	idea: PrivateIdea;
	number: number;
};
// Older releases saved private card numbers only on this device. Keep the
// local copy until the account confirms the import, including after offline use.
function importBookmarks(owner: string, items: Item[]) {
	const reader = account;
	if (!reader || reader.owner !== owner) return;
	const previous = items.flatMap((item) => {
		const saved = marks(owner, item.id).saved.filter(
			(n) => Number.isInteger(n) && n >= 0 && n < (item.cardInfo?.count ?? 0),
		);
		return saved.length ? [{ id: item.id, saved }] : [];
	});
	if (!previous.length) return;
	const ids = previous.flatMap(({ id, saved }) =>
		saved.map((n) => privateCardId(id, n)),
	);
	update((value) => ({
		...value,
		saved: [...new Set([...value.saved, ...ids])],
	}));
	void reader
		.flush()
		.then(() => {
			if (
				account !== reader ||
				!ids.every((id) => reader.snapshot.data.saved.includes(id))
			)
				return;
			for (const { id, saved } of previous) {
				mark(owner, id, {
					saved: marks(owner, id).saved.filter((n) => !saved.includes(n)),
				});
			}
		})
		.catch(() => {
			/* Retry on the next shelf load. */
		});
}

export function useCards(enabled: boolean, selected?: readonly string[]) {
	const { owner, shelf, reload, failed: offline } = usePrivateShelf(enabled);
	const [slots, set] = useState<Slot[]>([]);
	const [failed, fail] = useState(false);
	const [loaded, ready] = useState(false);
	const filter = selected
		?.filter((key) => key.startsWith("private-"))
		.join(",");
	useEffect(() => {
		if (!shelf || !owner) return;
		importBookmarks(owner, shelf.items);
		const books =
			filter === undefined
				? undefined
				: new Set(
						filter
							.split(",")
							.map((key) => key.slice("private-".length, key.lastIndexOf("-"))),
					);
		const controller = new AbortController();
		async function load(item: Item) {
			if (
				!item.cardInfo?.count ||
				(books && !books.has(item.id) && !marks(owner, item.id).saved.length)
			)
				return [];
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
	}, [shelf, owner, filter]);
	return {
		slots: slots.filter((s) => s.owner === owner),
		loaded,
		reload,
		failed: failed || offline,
		available: shelf?.items.some((i) => i.cardInfo),
	};
}

export function PrivateCard({
	slot,
	active,
	myBooks,
}: {
	slot: Slot;
	active: boolean;
	myBooks: boolean;
}) {
	const { owner, item, idea, number } = slot;
	const { data } = useSession();
	const key = privateCardId(item.id, number);
	const [, refreshMarks] = useState(0);
	useEffect(() => {
		const refresh = () => refreshMarks((n) => n + 1);
		window.addEventListener("private-marks", refresh);
		return () => window.removeEventListener("private-marks", refresh);
	}, []);
	const liked = data.ideaLikes?.includes(key) ?? false;
	const { locale, copy, notice, waiting } = useCardLanguage(active, item.id, {
		owner,
		number,
	});
	const hi = locale === "hi";
	const d = item.details ?? defaults(item.title);
	const lang = waiting ? "en" : languageTag(locale);
	const setup = copy?.setup ?? (hi ? idea.setupHi : idea.setup);
	const saved =
		data.saved.includes(key) || marks(owner, item.id).saved.includes(number);
	const actions = (
		<div className="card-actions">
			<button
				type="button"
				className="circle"
				aria-label="Like idea"
				aria-pressed={liked}
				onClick={() =>
					update((value) => ({
						...value,
						ideaLikes: toggle(value.ideaLikes ?? [], key),
					}))
				}
			>
				<Heart />
			</button>
			<button
				type="button"
				className="circle"
				aria-label="Save idea"
				aria-pressed={saved}
				onClick={() => {
					const old = marks(owner, item.id).saved;
					if (old.includes(number))
						mark(owner, item.id, { saved: old.filter((n) => n !== number) });
					update((value) => ({
						...value,
						saved: saved
							? value.saved.filter((id) => id !== key)
							: [...value.saved, key],
					}));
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
				{active && (
					<div className="switch-text private-language">
						{!waiting && (
							<PrivateListen
								key={slot.id + locale}
								slot={slot}
								locale={locale}
							/>
						)}
						<CardLanguage locale={locale} />
					</div>
				)}
			</div>
			<div className="copy">
				{notice}
				<p className="setup" lang={setup ? lang : "en"}>
					{setup ?? idea.topic}
				</p>
				<h1 className="question" lang={lang}>
					{copy?.hook ?? (hi ? idea.hookHi : idea.hook)}
				</h1>
				<div className="private-credit">
					<strong>{item.title}</strong>
					{d.author && <span>{d.author}</span>}
				</div>
				<div className="continue">
					<a
						className="primary"
						href={"/imports/" + item.id + "/source-" + number}
						onClick={(event) => {
							openLink(event, { privateSlot: slot.id, myBooks });
						}}
					>
						Read passage <ArrowRight aria-hidden="true" />
					</a>
					{actions}
				</div>
			</div>
		</article>
	);
}

function PrivateListen({
	slot,
	locale,
}: {
	slot: Slot;
	locale: NarrationLocale;
}) {
	const [playing, play] = useState(false);
	const [failed, fail] = useState(false);
	useEffect(() => {
		if (!playing) return;
		const audio = new Audio();
		const controller = new AbortController();
		const stop = () => play(false);
		const error = () => {
			if (!controller.signal.aborted) {
				fail(true);
				stop();
			}
		};
		audio.onended = stop;
		audio.onerror = error;
		request(
			slot.owner,
			slot.item.id + "/audio?part=hook&number=" + slot.number,
			{
				method: "POST",
				signal: controller.signal,
				headers: {
					"x-narration-consent": "sarvam",
					"x-narration-language": locale,
				},
			},
		)
			.then((response) => response.blob())
			.then((blob) => {
				if (controller.signal.aborted) return;
				audio.src = URL.createObjectURL(blob);
				return audio.play();
			})
			.catch(error);
		return () => {
			controller.abort();
			audio.pause();
			if (audio.src) URL.revokeObjectURL(audio.src);
		};
	}, [playing, slot.owner, slot.item.id, slot.number, locale]);
	const label = playing
		? "Stop narration"
		: failed
			? "Retry audio"
			: "Listen with Sarvam";
	return (
		<button
			aria-label={label}
			title={label}
			type="button"
			onClick={() => {
				fail(false);
				play(!playing);
			}}
		>
			{playing ? <Square /> : failed ? "Retry" : <Headphones />}
		</button>
	);
}
