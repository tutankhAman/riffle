import { useCallback, useEffect, useRef, useState } from "react";
import type { PreparedStory } from "@riffle/core/catalog";
import { createClient } from "@riffle/api-client";
import { activity } from "../library/session";
import { BookPlayer } from "../narration/BookPlayer";
import { FollowNarration, SpokenLine } from "../narration/Spoken";
import { openLink } from "../navigation";
import "./volume.css";

type Section = { ordinal: number; chapter: string };
type WindowData = {
	contents: Section[];
	blocks: (Section & { text: string })[];
	next: number | null;
};
const client = createClient(location.origin);
function useReading(story: PreparedStory, data: WindowData | undefined) {
	const position = useRef(0);
	useEffect(() => {
		if (!data) return;
		position.current = data.blocks[0]?.ordinal ?? 0;
		const nodes = Array.from(
			document.querySelectorAll<HTMLElement>("[data-volume]"),
		);
		const visible = new Set<HTMLElement>();
		const observer = new IntersectionObserver((entries) => {
			for (const e of entries)
				if (e.target instanceof HTMLElement) {
					if (e.isIntersecting) visible.add(e.target);
					else visible.delete(e.target);
				}
		});
		for (const node of nodes) observer.observe(node);
		let last = performance.now(),
			input = last;
		const active = () => {
			input = performance.now();
		};
		const events = ["scroll", "keydown", "pointerdown", "focus"];
		for (const name of events)
			window.addEventListener(name, active, { passive: true });
		const dwell = new Map<number, number>();
		const timer = setInterval(() => {
			const now = performance.now(),
				ms = Math.min(1000, Math.round(now - last));
			last = now;
			if (
				ms <= 0 ||
				document.hidden ||
				!document.hasFocus() ||
				now - input > 60000
			)
				return;
			const read: [number, number][] = [];
			const cover = document
				.querySelector(".volume .book-audio")
				?.getBoundingClientRect();
			const top = cover && cover.top < 10 ? cover.bottom : 0;
			let first = Infinity;
			for (const node of visible) {
				const rect = node.getBoundingClientRect();
				const shown =
					Math.min(innerHeight - 64, rect.bottom) - Math.max(top, rect.top);
				if (
					rect.height <= 0 ||
					shown < 0.55 * Math.min(innerHeight - 64 - top, rect.height)
				)
					continue;
				const ordinal = Number(node.dataset.volume);
				first = Math.min(first, ordinal);
				const weight = Array.from(node.textContent ?? "").length;
				const before = dwell.get(ordinal) ?? 0,
					needed = Math.max(1400, weight * 30);
				dwell.set(ordinal, before + ms);
				if (before < needed && before + ms >= needed)
					read.push([ordinal, weight]);
			}
			if (Number.isFinite(first)) {
				position.current = first;
				activity(story, {
					kind: "exposure",
					context: false,
					ms,
					blocks: [],
					volume: { position: first, read },
				});
			}
		}, 750);
		return () => {
			clearInterval(timer);
			observer.disconnect();
			for (const name of events) window.removeEventListener(name, active);
		};
	}, [story, data]);
	return position;
}

export default function Volume({
	story,
	initial,
	large,
	toggleSize,
}: {
	story: PreparedStory;
	initial: number;
	large: boolean;
	toggleSize: () => void;
}) {
	const [start, setStart] = useState(initial);
	const [data, setData] = useState<WindowData>();
	const [failed, setFailed] = useState(false);
	const [attempt, retry] = useState(0);
	const [session, reset] = useState(0);
	const [spoken, setSpoken] = useState<number>();
	const position = useReading(story, data);
	const windowData = useRef(data);
	windowData.current = data;
	const heard = useCallback(
		(block: number, ms: number) => {
			const line = windowData.current?.blocks.find(
				(row) => row.ordinal === block,
			);
			if (line)
				activity(story, {
					kind: "exposure",
					context: false,
					ms,
					blocks: [],
					volume: {
						position: block,
						read: [[block, Array.from(line.text).length]],
					},
				});
		},
		[story],
	);
	const follow = useCallback((ordinal: number) => setSpoken(ordinal), []);
	useEffect(() => {
		const controller = new AbortController();
		setFailed(false);
		setData(undefined);
		async function load() {
			const result = await client.editions({ id: story.editionId }).volume.get({
				query: { idea: story.id, start },
				fetch: {
					signal: AbortSignal.any([
						controller.signal,
						AbortSignal.timeout(12000),
					]),
				},
			});
			if (!result.data?.blocks.length) throw Error();
			if (!controller.signal.aborted) setData(result.data);
		}
		load().catch(() => {
			if (!controller.signal.aborted) setFailed(true);
		});
		return () => controller.abort();
	}, [story, start, attempt]);
	useEffect(() => {
		if (!data || spoken === undefined) return;
		const node = document.querySelector('[data-volume="' + spoken + '"]');
		if (!node) {
			setData(undefined);
			setStart(spoken);
			return;
		}
		const mark = node.querySelector("mark.spoken") ?? node;
		const rect = mark.getBoundingClientRect();
		if (rect.top < 160 || rect.bottom > innerHeight - 76)
			mark.scrollIntoView({ block: "center" });
	}, [spoken, data]);
	function jump(ordinal: number) {
		reset((n) => n + 1);
		setSpoken(undefined);
		history.replaceState(
			history.state,
			"",
			"#/volume/" + story.id + "/" + ordinal,
		);
		setStart(ordinal);
		window.scrollTo(0, 0);
	}
	const chapter = data?.contents.filter((c) => c.ordinal <= start).at(-1);
	return (
		<FollowNarration follow>
			<div className="volume">
				<a className="label" href={"#/book/" + story.id} onClick={openLink}>
					{story.author} · English original
				</a>
				<h1>{story.title}</h1>
				{failed ? (
					<div role="alert">
						This section is unavailable. Check your connection or return to the
						book.{" "}
						<button
							className="pill"
							type="button"
							onClick={() => retry((n) => n + 1)}
						>
							Retry
						</button>
					</div>
				) : (
					<>
						<div className="volume-tools">
							<select
								disabled={!data}
								aria-label="Go to chapter"
								value={chapter?.ordinal ?? 0}
								onChange={(e) => jump(Number(e.target.value))}
							>
								{data?.contents.map((c) => (
									<option key={c.ordinal} value={c.ordinal}>
										{c.chapter}
									</option>
								))}
							</select>
							<button
								type="button"
								className="pill"
								aria-label="Large text"
								aria-pressed={large}
								onClick={toggleSize}
							>
								Aa
							</button>
						</div>
						{(data || spoken !== undefined) && (
							<BookPlayer
								key={session}
								story={story}
								firstBlock={start}
								onBlock={follow}
								onHeard={heard}
								currentBlock={() => position.current}
							/>
						)}
						{!data ? (
							<p role="status">Opening section…</p>
						) : (
							<>
								<div className="actions">
									<button
										type="button"
										disabled={!start}
										onClick={() => jump(Math.max(0, start - 24))}
									>
										Previous section
									</button>
									<small>
										¶ {start + 1}–{start + data.blocks.length}
									</small>
									{data.next !== null && (
										<button type="button" onClick={() => jump(data.next!)}>
											Next section
										</button>
									)}
								</div>
								{data.blocks.map((row, i) => (
									<div key={row.ordinal}>
										{row.chapter !== data.blocks[i - 1]?.chapter && (
											<h2>{row.chapter}</h2>
										)}
										<p lang="en" data-volume={row.ordinal}>
											<SpokenLine block={row.ordinal} line={row.text} />
										</p>
									</div>
								))}
								{data.next !== null ? (
									<button
										type="button"
										className="primary"
										onClick={() => jump(data.next!)}
									>
										Continue reading
									</button>
								) : (
									<h2>End of book</h2>
								)}
							</>
						)}
					</>
				)}
			</div>
		</FollowNarration>
	);
}
